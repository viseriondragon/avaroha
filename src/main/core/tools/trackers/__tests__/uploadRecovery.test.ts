import { createHash } from 'node:crypto'
import bencode from 'bencode'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GazelleClient, TrackerUploadUncertainError, resetTrackerRateLimiter } from '../gazelle'
import { RedactedClient } from '../redacted'
import type { TrackerUploadFiles } from '../types'

const info = {
  name: 'Album',
  source: 'TEST',
  private: 1,
  'piece length': 16384,
  pieces: new Uint8Array(20),
  files: [{ length: 1, path: ['track.flac'] }]
}
const torrentData = bencode.encode({ info })
const hash = createHash('sha1').update(bencode.encode(info)).digest('hex')
const found = {
  group: { id: 22 },
  torrent: { id: 11, infoHash: hash.toUpperCase() }
}
const missing = { status: 'failure', error: 'bad parameters' }

function json(response: unknown): Response {
  return Response.json({ status: 'success', response })
}

function client(apiKey = 'key', Client = GazelleClient): GazelleClient {
  return new Client({
    siteUrl: 'example.test',
    announceUrl: 'announce.example.test',
    apiKey,
    sessionCookie: 'session',
    releaseTypes: {},
    rateLimits: {
      apiKey: { maxRequests: 100, windowMs: 1000 },
      session: { maxRequests: 100, windowMs: 1000 }
    }
  })
}

afterEach(() => {
  resetTrackerRateLimiter()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe.each([
  { name: 'API', apiKey: 'key', Client: GazelleClient, logs: false },
  { name: 'site page', apiKey: '', Client: GazelleClient, logs: false },
  { name: 'RED with logs', apiKey: 'key', Client: RedactedClient, logs: true }
])('$name upload recovery', ({ apiKey, Client, logs }) => {
  const files: TrackerUploadFiles = {
    torrentData,
    logFiles: logs ? [{ filename: 'rip.log', data: new Uint8Array([1]) }] : []
  }

  it('recovers an accepted upload after losing its response without repeating the POST', async () => {
    let posts = 0
    const lookups: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
      const url = new URL(input)
      if (url.searchParams.get('action') === 'index') return json({ authkey: 'ak', passkey: 'pk' })
      if (init?.method === 'POST') {
        posts++
        if (posts === 1) throw new TypeError('Connection closed after upload was accepted')
        return json({ torrentid: 11, groupid: 22 })
      }
      expect(url.searchParams.get('action')).toBe('torrent')
      lookups.push(url.searchParams.get('hash') ?? '')
      return posts ? json(found) : Response.json(missing)
    }))

    await expect(client(apiKey, Client).upload({ title: 'Album' }, files)).resolves.toMatchObject({
      torrentId: 11, groupId: 22
    })
    expect(posts).toBe(1)
    expect(lookups.map((value) => value.toLowerCase())).toEqual([hash, hash])
  })

  it.each([
    { name: 'HTTP 503', respond: () => new Response('Unavailable', { status: 503 }) },
    { name: 'HTTP 429', respond: () => new Response('rate limit', { status: 429 }) },
    { name: 'a timeout', respond: (): Response => { throw new DOMException('Timed out', 'TimeoutError') } },
    { name: 'an unreadable body', respond: () => {
      const response = new Response('')
      vi.spyOn(response, 'text').mockRejectedValue(new TypeError('Body connection lost'))
      return response
    } },
    { name: 'an invalid success response', respond: () => new Response('not an upload result') }
  ])('recovers after $name using the torrent hash', async ({ respond }) => {
    let posts = 0
    vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
      if (input.includes('action=index')) return json({ authkey: 'ak', passkey: 'pk' })
      if (init?.method === 'POST') {
        posts++
        return respond()
      }
      return posts ? json(found) : Response.json(missing)
    }))

    await expect(client(apiKey, Client).upload({}, files)).resolves.toEqual({ torrentId: 11, groupId: 22 })
    expect(posts).toBe(1)
  })

  it('keeps the result unknown when the post-upload lookup is negative', async () => {
    let posts = 0
    vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
      if (input.includes('action=index')) return json({ authkey: 'ak', passkey: 'pk' })
      if (init?.method === 'POST') {
        posts++
        throw new TypeError('Response lost')
      }
      return Response.json(missing)
    }))

    await expect(client(apiKey, Client).upload({}, files)).rejects.toMatchObject({
      name: 'TrackerUploadUncertainError',
      message: expect.stringContaining(hash)
    })
    expect(posts).toBe(1)
  })

  it('finds an earlier accepted upload on retry with a new client', async () => {
    let posts = 0
    let visible = false
    vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
      if (input.includes('action=index')) return json({ authkey: 'ak', passkey: 'pk' })
      if (init?.method === 'POST') {
        posts++
        throw new TypeError('Response lost')
      }
      return visible ? json(found) : Response.json(missing)
    }))

    await expect(client(apiKey, Client).upload({}, files)).rejects.toBeInstanceOf(TrackerUploadUncertainError)
    visible = true
    await expect(client(apiKey, Client).upload({}, files)).resolves.toEqual({ torrentId: 11, groupId: 22 })
    expect(posts).toBe(1)
  })

  it('does not reconcile or resend after cancellation', async () => {
    const controller = new AbortController()
    let posts = 0
    let lookups = 0
    vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
      if (input.includes('action=index')) return json({ authkey: 'ak', passkey: 'pk' })
      if (init?.method === 'POST') {
        posts++
        controller.abort()
        throw controller.signal.reason
      }
      lookups++
      return Response.json(missing)
    }))

    await expect(client(apiKey, Client).upload({}, files, controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
    expect(posts).toBe(1)
    expect(lookups).toBe(1)
  })
})

describe('upload hash checks', () => {
  it.each([
    { name: 'a denied lookup', result: () => Response.json({ status: 'failure', error: 'Permission denied' }) },
    { name: 'a missing endpoint', result: () => new Response('', { status: 404 }) },
    { name: 'invalid JSON', result: () => new Response('not JSON') },
    { name: 'missing IDs', result: () => json({}) },
    { name: 'a different hash', result: () => json({ ...found, torrent: { ...found.torrent, infoHash: '0'.repeat(40) } }) }
  ])('does not upload after $name', async ({ result }) => {
    let posts = 0
    vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
      if (init?.method === 'POST') posts++
      return input.includes('action=index') ? json({ authkey: 'ak', passkey: 'pk' }) : result()
    }))

    await expect(client().upload({}, { torrentData })).rejects.toThrow('Upload was not sent')
    expect(posts).toBe(0)
  })

  it('does not treat a failed recovery lookup as permission to resend', async () => {
    let posts = 0
    vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
      if (input.includes('action=index')) return json({ authkey: 'ak', passkey: 'pk' })
      if (init?.method === 'POST') {
        posts++
        return new Response('Gateway timeout', { status: 504 })
      }
      return Response.json(posts ? { status: 'failure', error: 'Permission denied' } : missing)
    }))

    await expect(client().upload({}, { torrentData })).rejects.toBeInstanceOf(TrackerUploadUncertainError)
    expect(posts).toBe(1)
  })

  it('preserves an explicit upload rejection without retrying', async () => {
    let posts = 0
    let lookups = 0
    vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
      if (input.includes('action=index')) return json({ authkey: 'ak', passkey: 'pk' })
      if (init?.method === 'POST') {
        posts++
        return Response.json({ status: 'failure', error: 'Title is required' })
      }
      lookups++
      return Response.json(missing)
    }))

    await expect(client().upload({}, { torrentData })).rejects.toThrow('Title is required')
    expect(posts).toBe(1)
    expect(lookups).toBe(1)
  })

  it('recovers a success response that is missing its IDs', async () => {
    let posts = 0
    vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
      if (input.includes('action=index')) return json({ authkey: 'ak', passkey: 'pk' })
      if (init?.method === 'POST') {
        posts++
        return json({})
      }
      return posts ? json(found) : Response.json(missing)
    }))

    await expect(client().upload({}, { torrentData })).resolves.toEqual({ torrentId: 11, groupId: 22 })
    expect(posts).toBe(1)
  })

  it('does not accept a different torrent as the recovered upload', async () => {
    let posts = 0
    vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
      if (input.includes('action=index')) return json({ authkey: 'ak', passkey: 'pk' })
      if (init?.method === 'POST') {
        posts++
        throw new TypeError('Response lost')
      }
      return posts
        ? json({ ...found, torrent: { ...found.torrent, infoHash: '0'.repeat(40) } })
        : Response.json(missing)
    }))

    await expect(client().upload({}, { torrentData })).rejects.toBeInstanceOf(TrackerUploadUncertainError)
    expect(posts).toBe(1)
  })

  it('still retries read-only hash lookups after a server error', async () => {
    vi.useFakeTimers()
    let lookups = 0
    vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
      expect(init?.method).toBe('GET')
      if (input.includes('action=index')) return json({ authkey: 'ak', passkey: 'pk' })
      lookups++
      return lookups === 1 ? new Response('Unavailable', { status: 503 }) : json(found)
    }))

    const assertion = expect(client().upload({}, { torrentData })).resolves.toEqual({ torrentId: 11, groupId: 22 })
    await vi.runAllTimersAsync()
    await assertion
    expect(lookups).toBe(2)
  })

  it.each([
    { name: 'Uint8Array', data: torrentData },
    { name: 'ArrayBuffer', data: Uint8Array.from(torrentData).buffer },
    { name: 'Blob', data: new Blob([torrentData]) }
  ])('checks the info dictionary hash for $name input', async ({ data }) => {
    const hashes: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
      if (input.includes('action=index')) return json({ authkey: 'ak', passkey: 'pk' })
      expect(init?.method).toBe('GET')
      hashes.push(new URL(input).searchParams.get('hash') ?? '')
      return json(found)
    }))

    await expect(client().upload({}, { torrentData: data })).resolves.toEqual({ torrentId: 11, groupId: 22 })
    expect(hashes).toEqual([hash.toUpperCase()])
  })

  it.each([
    { error: 'bad hash parameter', status: 200 },
    { error: 'bad parameters', status: 400 }
  ])('accepts a missing-hash response ($error, HTTP $status) before a first upload', async ({ error, status }) => {
    let posts = 0
    vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
      if (input.includes('action=index')) return json({ authkey: 'ak', passkey: 'pk' })
      if (init?.method === 'POST') {
        posts++
        return json({ torrentId: 11, groupId: 22 })
      }
      return Response.json({ status: 'failure', error }, { status })
    }))

    await expect(client().upload({}, { torrentData })).resolves.toMatchObject({ torrentId: 11, groupId: 22 })
    expect(posts).toBe(1)
  })

  it('rejects malformed torrent data before an upload POST', async () => {
    const fetchMock = vi.fn(async () => json({ authkey: 'ak', passkey: 'pk' }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(client().upload({}, { torrentData: new Uint8Array([1, 2, 3]) })).rejects.toThrow('Invalid torrent file')
    expect(fetchMock.mock.calls).toHaveLength(1)
  })
})
