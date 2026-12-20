import { createHash } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import bencode from 'bencode'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { TrackerConfig } from '@shared/types/config'
import { createGazelleTracker } from '../factory'
import { GazelleClient, resetTrackerClients } from '../gazelle'
import { OrpheusClient } from '../orpheus'
import { RedactedClient } from '../redacted'
import type { GazelleClientOptions, TrackerUploadFiles } from '../types'
import { TrackerUploadUncertainError, previousPieceLength } from '../uploadRecovery'

const info = {
  name: 'Album',
  source: 'TEST',
  private: 1,
  'piece length': 16384,
  pieces: new Uint8Array(20),
  files: [{ length: 1, path: ['track.flac'] }]
}
const torrentData = Uint8Array.from(bencode.encode({ info }))
const hash = createHash('sha1').update(bencode.encode(info)).digest('hex')
const found = {
  group: { id: 22 },
  torrent: { id: 11, infoHash: hash.toUpperCase() }
}
const missing = { status: 'failure', error: 'bad parameters' }

function json(response: unknown): Response {
  return Response.json({ status: 'success', response })
}

/** Answers the sign-in and OPS endpoint-catalog calls every upload makes first. */
function setup(input: string): Response | null {
  const action = new URL(input).searchParams.get('action')
  if (action === 'index') return json({ authkey: 'ak', passkey: 'pk' })
  if (action === 'endpoint') return Response.json({ status: 'failure', error: 'unknown action' })
  return null
}

type Client = typeof GazelleClient

function tracker(apiKey = 'key', Client: Client = GazelleClient, extra: Partial<GazelleClientOptions> = {}) {
  const cfg: TrackerConfig = {
    enabled: true,
    siteUrl: 'example.test',
    announceUrl: 'announce.example.test',
    apiKey,
    sessionCookie: 'session',
    coverImageHost: ''
  }
  const client = new Client({
    ...cfg,
    releaseTypes: {},
    rateLimits: { windowMs: 1000, maxRequests: { session: 100, apiKey: 100 } },
    ...extra
  })
  return createGazelleTracker('redacted', cfg, client)
}

afterEach(() => {
  resetTrackerClients()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe.each([
  { name: 'API', apiKey: 'key', Client: GazelleClient, logs: false, extra: {} },
  { name: 'site page', apiKey: '', Client: GazelleClient, logs: false, extra: {} },
  { name: 'RED with logs', apiKey: 'key', Client: RedactedClient, logs: true, extra: {} },
  { name: 'OPS', apiKey: 'key', Client: OrpheusClient as Client, logs: false, extra: {} },
  { name: 'DG', apiKey: 'key', Client: GazelleClient, logs: false, extra: { apiKeyPrefix: 'token ' } }
])('$name upload recovery', ({ apiKey, Client, logs, extra }) => {
  const files: TrackerUploadFiles = {
    torrentData,
    logFiles: logs ? [{ filename: 'rip.log', data: new Uint8Array([1]) }] : []
  }
  const upload = (signal?: AbortSignal) => tracker(apiKey, Client, extra).upload({ title: 'Album' }, files, signal)

  it('recovers an accepted upload after losing its response without repeating the POST', async () => {
    let posts = 0
    const lookups: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
      const ready = setup(input)
      if (ready) return ready
      if (init?.method === 'POST') {
        posts++
        if (posts === 1) throw new TypeError('Connection closed after upload was accepted')
        return json({ torrentid: 11, groupid: 22 })
      }
      const url = new URL(input)
      expect(url.searchParams.get('action')).toBe('torrent')
      lookups.push(url.searchParams.get('hash') ?? '')
      return posts ? json(found) : Response.json(missing)
    }))

    await expect(upload()).resolves.toMatchObject({ torrentId: 11, groupId: 22 })
    expect(posts).toBe(1)
    expect(lookups.map((value) => value.toLowerCase())).toEqual([hash, hash])
  })

  it.each([
    { name: 'HTTP 503', respond: () => new Response('Unavailable', { status: 503 }) },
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
      const ready = setup(input)
      if (ready) return ready
      if (init?.method === 'POST') {
        posts++
        return respond()
      }
      return posts ? json(found) : Response.json(missing)
    }))

    await expect(upload()).resolves.toEqual({ torrentId: 11, groupId: 22 })
    expect(posts).toBe(1)
  })

  it('treats a rate-limited upload as not sent', async () => {
    let posts = 0
    let lookups = 0
    vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
      const ready = setup(input)
      if (ready) return ready
      if (init?.method === 'POST') {
        posts++
        return new Response('rate limit', { status: 429 })
      }
      lookups++
      return Response.json(missing)
    }))

    await expect(upload()).rejects.toThrow('Rate limited')
    expect(posts).toBe(1)
    expect(lookups).toBe(1)
  })

  it('keeps the result unknown when the post-upload lookup is negative', async () => {
    let posts = 0
    vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
      const ready = setup(input)
      if (ready) return ready
      if (init?.method === 'POST') {
        posts++
        throw new TypeError('Response lost')
      }
      return Response.json(missing)
    }))

    await expect(upload()).rejects.toMatchObject({
      name: 'TrackerUploadUncertainError',
      message: expect.stringContaining(hash)
    })
    expect(posts).toBe(1)
  })

  it('finds an earlier accepted upload on retry with a new client', async () => {
    let posts = 0
    let visible = false
    vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
      const ready = setup(input)
      if (ready) return ready
      if (init?.method === 'POST') {
        posts++
        throw new TypeError('Response lost')
      }
      return visible ? json(found) : Response.json(missing)
    }))

    await expect(upload()).rejects.toBeInstanceOf(TrackerUploadUncertainError)
    visible = true
    await expect(upload()).resolves.toEqual({ torrentId: 11, groupId: 22 })
    expect(posts).toBe(1)
  })

  it('does not reconcile or resend after cancellation', async () => {
    const controller = new AbortController()
    let posts = 0
    let lookups = 0
    vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
      const ready = setup(input)
      if (ready) return ready
      if (init?.method === 'POST') {
        posts++
        controller.abort()
        throw controller.signal.reason
      }
      lookups++
      return Response.json(missing)
    }))

    await expect(upload(controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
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
      return setup(input) ?? result()
    }))

    await expect(tracker().upload({}, { torrentData })).rejects.toThrow('Upload was not sent')
    expect(posts).toBe(0)
  })

  it('does not count a failed health gate as an unclear upload', async () => {
    let posts = 0
    let lookups = 0
    let gateOpen = true
    vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
      const ready = setup(input)
      if (ready) return ready
      if (init?.method === 'POST') posts++
      lookups++
      gateOpen = false
      return Response.json(missing)
    }))
    const gated = tracker('key', GazelleClient, {
      beforeRequest: () => {
        if (!gateOpen) throw new Error('Redacted is not selected or its health checks have not passed.')
      }
    })

    await expect(gated.upload({}, { torrentData })).rejects.toThrow('health checks have not passed')
    expect(posts).toBe(0)
    expect(lookups).toBe(1)
  })

  it('does not treat a failed recovery lookup as permission to resend', async () => {
    let posts = 0
    vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
      const ready = setup(input)
      if (ready) return ready
      if (init?.method === 'POST') {
        posts++
        return new Response('Gateway timeout', { status: 504 })
      }
      return Response.json(posts ? { status: 'failure', error: 'Permission denied' } : missing)
    }))

    await expect(tracker().upload({}, { torrentData })).rejects.toBeInstanceOf(TrackerUploadUncertainError)
    expect(posts).toBe(1)
  })

  it('preserves an explicit upload rejection without retrying', async () => {
    let posts = 0
    let lookups = 0
    vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
      const ready = setup(input)
      if (ready) return ready
      if (init?.method === 'POST') {
        posts++
        return Response.json({ status: 'failure', error: 'Title is required' })
      }
      lookups++
      return Response.json(missing)
    }))

    await expect(tracker().upload({}, { torrentData })).rejects.toThrow('Title is required')
    expect(posts).toBe(1)
    expect(lookups).toBe(1)
  })

  it('recovers a success response that is missing its IDs', async () => {
    let posts = 0
    vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
      const ready = setup(input)
      if (ready) return ready
      if (init?.method === 'POST') {
        posts++
        return json({})
      }
      return posts ? json(found) : Response.json(missing)
    }))

    await expect(tracker().upload({}, { torrentData })).resolves.toEqual({ torrentId: 11, groupId: 22 })
    expect(posts).toBe(1)
  })

  it('does not accept a different torrent as the recovered upload', async () => {
    let posts = 0
    vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
      const ready = setup(input)
      if (ready) return ready
      if (init?.method === 'POST') {
        posts++
        throw new TypeError('Response lost')
      }
      return posts
        ? json({ ...found, torrent: { ...found.torrent, infoHash: '0'.repeat(40) } })
        : Response.json(missing)
    }))

    await expect(tracker().upload({}, { torrentData })).rejects.toBeInstanceOf(TrackerUploadUncertainError)
    expect(posts).toBe(1)
  })

  it('still retries read-only hash lookups after a server error', async () => {
    vi.useFakeTimers()
    let lookups = 0
    vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
      expect(init?.method).toBe('GET')
      const ready = setup(input)
      if (ready) return ready
      lookups++
      return lookups === 1 ? new Response('Unavailable', { status: 503 }) : json(found)
    }))

    const assertion = expect(tracker().upload({}, { torrentData })).resolves.toEqual({ torrentId: 11, groupId: 22 })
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
      const ready = setup(input)
      if (ready) return ready
      expect(init?.method).toBe('GET')
      hashes.push(new URL(input).searchParams.get('hash') ?? '')
      return json(found)
    }))

    await expect(tracker().upload({}, { torrentData: data })).resolves.toEqual({ torrentId: 11, groupId: 22 })
    expect(hashes).toEqual([hash.toUpperCase()])
  })

  it.each([
    { error: 'bad hash parameter', status: 200 },
    { error: 'bad parameters', status: 400 }
  ])('accepts a missing-hash response ($error, HTTP $status) before a first upload', async ({ error, status }) => {
    let posts = 0
    vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
      const ready = setup(input)
      if (ready) return ready
      if (init?.method === 'POST') {
        posts++
        return json({ torrentId: 11, groupId: 22 })
      }
      return Response.json({ status: 'failure', error }, { status })
    }))

    await expect(tracker().upload({}, { torrentData })).resolves.toMatchObject({ torrentId: 11, groupId: 22 })
    expect(posts).toBe(1)
  })

  it('rejects malformed torrent data before any request', async () => {
    const fetchMock = vi.fn(async () => json({ authkey: 'ak', passkey: 'pk' }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(tracker().upload({}, { torrentData: new Uint8Array([1, 2, 3]) })).rejects.toThrow('Invalid torrent file')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('uploads once without lookups when OPS needs an API key for them', async () => {
    let posts = 0
    let lookups = 0
    vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
      const action = new URL(input).searchParams.get('action')
      if (action === 'index') return json({ authkey: 'ak', passkey: 'pk' })
      if (action === 'endpoint') {
        return json([
          { endpoint: 'endpoint', alias: [], cost: 0, need_token: false },
          { endpoint: 'torrent', alias: [], cost: 0, need_token: true }
        ])
      }
      if (init?.method === 'POST') {
        posts++
        throw new TypeError('Response lost')
      }
      lookups++
      return Response.json(missing)
    }))

    await expect(tracker('', OrpheusClient as Client).upload({}, { torrentData }))
      .rejects.toBeInstanceOf(TrackerUploadUncertainError)
    expect(posts).toBe(1)
    expect(lookups).toBe(0)
  })
})

describe('previousPieceLength', () => {
  it('reads the piece length of an earlier attempt and ignores missing or broken files', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'avaroha-piece-length-'))
    try {
      const path = join(dir, 'Album - RED.torrent')
      await writeFile(path, torrentData)
      expect(await previousPieceLength(path)).toBe(16384)
      expect(await previousPieceLength(join(dir, 'missing.torrent'))).toBeUndefined()
      expect(await previousPieceLength(undefined)).toBeUndefined()
      await writeFile(path, 'not a torrent')
      expect(await previousPieceLength(path)).toBeUndefined()
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
