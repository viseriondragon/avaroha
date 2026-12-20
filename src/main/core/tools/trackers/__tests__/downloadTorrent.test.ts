import { afterEach, describe, expect, it, vi } from 'vitest'
import { GazelleClient, resetTrackerClients } from '../gazelle'

afterEach(() => {
  resetTrackerClients()
  vi.unstubAllGlobals()
})

function client(beforeRequest?: () => void): GazelleClient {
  return new GazelleClient({
    siteUrl: 'tracker.example',
    announceUrl: 'announce.tracker.example',
    apiKey: 'key',
    sessionCookie: 'cookie',
    releaseTypes: {},
    rateLimits: { windowMs: 1000, maxRequests: { session: 100, apiKey: 100 } },
    beforeRequest
  })
}

function stub(body: () => Response): ReturnType<typeof vi.fn> {
  const fetch = vi.fn(async (input: string) =>
    new URL(input).searchParams.get('action') === 'index'
      ? Response.json({ status: 'success', response: { authkey: 'ak', passkey: 'pk' } })
      : body()
  )
  vi.stubGlobal('fetch', fetch)
  return fetch
}

describe('downloadTorrent', () => {
  it('returns the .torrent bytes, signed with the account keys', async () => {
    const torrent = new TextEncoder().encode('d4:infod4:name5:Albumee')
    const fetch = stub(() => new Response(torrent))

    await expect(client().downloadTorrent(42)).resolves.toEqual(torrent)
    const url = new URL(fetch.mock.calls.at(-1)![0] as string)
    expect(url.pathname).toBe('/torrents.php')
    expect(Object.fromEntries(url.searchParams)).toEqual({ action: 'download', id: '42', authkey: 'ak', torrent_pass: 'pk' })
  })

  it('rejects a login or error page', async () => {
    stub(() => new Response('<html>Login</html>'))
    await expect(client().downloadTorrent(42)).rejects.toThrow('instead of a .torrent file')
  })

  it('stops a rate-limited download and other failures', async () => {
    stub(() => new Response('', { status: 429 }))
    await expect(client().downloadTorrent(42)).rejects.toThrow('Rate limited')
    resetTrackerClients()
    stub(() => new Response('', { status: 404 }))
    await expect(client().downloadTorrent(42)).rejects.toThrow('status 404')
  })

  it('asks the health gate first', async () => {
    const fetch = stub(() => new Response('d4:infodee'))
    const gated = client(() => {
      throw new Error('not ready')
    })
    await expect(gated.downloadTorrent(42)).rejects.toThrow('not ready')
    expect(fetch).not.toHaveBeenCalled()
  })
})
