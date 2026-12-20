import bencode from 'bencode'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HealthRow } from '@shared/types'
import type { Config } from '@shared/types/config'
import { defaultConfig } from '@main/core/config/defaults'
import type { TorrentMeta } from '@main/core/tools/torrent/createTorrent'

const health = vi.hoisted(() => ({ ready: true, fresh: true, checked: [] as HealthRow[] }))
const trackers = vi.hoisted(() => ({ list: [] as unknown[] }))

vi.mock('@main/services/trackerHealthStore', () => ({
  trackerHealthStore: {
    ready: () => health.ready,
    freshReady: () => health.fresh,
    rows: (_cfg: unknown, id: string) => (['api', 'session'] as const).map((mode) => ({
      id: `trackers:${id}:${mode}`, name: '', group: 'Trackers', status: 'available'
    })),
    recordResult: vi.fn()
  }
}))
vi.mock('@main/core/tools/trackers/health', () => ({
  healthcheckTrackers: vi.fn(async () => health.checked)
}))
vi.mock('@main/core/tools/trackers', () => ({
  createEnabledTrackers: () => trackers.list
}))

const { CrosspostService } = await import('../crosspostService')

const sourceTorrent = Uint8Array.from(bencode.encode({
  announce: 'https://source.example/secret/announce',
  'announce-list': [['https://source.example/secret/announce']],
  info: { name: 'Album', 'piece length': 16384, pieces: new Uint8Array(20), length: 1, source: 'RED' }
}))

const RAW = {
  group: { id: 42, name: 'Album', year: 2001, releaseType: 1, tags: ['rock'], wikiImage: '', musicInfo: { artists: [{ name: 'Artist' }] } },
  torrent: { id: 7, filePath: 'Artist - Album', userId: 5, username: 'someone', description: 'notes', format: 'FLAC', encoding: 'Lossless', media: 'WEB', hasLog: true, fileList: 'rip.log{{{10}}}' }
}

function fakeTracker(id: string, site: string) {
  return {
    id,
    name: id,
    upload: vi.fn(async () => ({ torrentId: 900, groupId: 901 })),
    client: {
      siteUrl: `https://${site}`,
      announce: `https://announce.${site}/pk/announce`,
      torrentUrl: (torrentId: number) => `https://${site}/torrents.php?torrentid=${torrentId}`,
      groupUrl: (groupId: number) => `https://${site}/torrents.php?id=${groupId}`,
      torrent: vi.fn(async () => RAW),
      downloadTorrent: vi.fn(async () => sourceTorrent),
      browse: vi.fn(async () => ({ results: [{ groupId: 55, groupName: 'Album', groupYear: 2001, artist: 'Artist', tags: [] }] })),
      ensureAuthenticated: vi.fn(async () => undefined),
      authenticate: vi.fn(async () => ({ authkey: 'ak', passkey: 'pk', id: 1 }))
    }
  }
}

function config(): Config {
  const cfg = defaultConfig()
  for (const [id, site] of [['redacted', 'red.example'], ['desigaane', 'dg.example']] as const) {
    cfg.trackers[id] = { ...cfg.trackers[id], enabled: true, siteUrl: site, announceUrl: `announce.${site}`, apiKey: 'k', sessionCookie: 's' }
  }
  return cfg
}

let source: ReturnType<typeof fakeTracker>
let target: ReturnType<typeof fakeTracker>

beforeEach(() => {
  health.ready = true
  health.fresh = true
  health.checked = []
  source = fakeTracker('redacted', 'red.example')
  target = fakeTracker('desigaane', 'dg.example')
  trackers.list = [source, target]
})

afterEach(() => {
  vi.clearAllMocks()
})

const service = (cfg = config()) => new CrosspostService({ getConfig: () => cfg })
const request = {
  sourceTrackerId: 'redacted' as const,
  targetTrackerId: 'desigaane' as const,
  sourceTorrentId: 7,
  releaseTypeId: 1,
  releaseDescription: 'notes',
  groupId: null,
  rehostCover: false,
  addToClient: false
}

describe('crosspost preview', () => {
  it('maps the source and preselects the matching group on the target', async () => {
    const preview = await service().preview('redacted', 'desigaane', 'https://red.example/torrents.php?torrentid=7')
    expect(preview).toMatchObject({ title: 'Album', tags: 'rock', suggestedGroupId: 55, seedSavePath: null })
    expect(preview.targetGroups.map((group) => group.groupId)).toEqual([55])
  })

  it('refuses a link from another tracker', async () => {
    await expect(service().preview('redacted', 'desigaane', 'https://dg.example/torrents.php?torrentid=7'))
      .rejects.toThrow('not from Redacted')
    expect(source.client.torrent).not.toHaveBeenCalled()
  })

  it('refuses a tracker that is turned off', async () => {
    trackers.list = [source]
    await expect(service().preview('redacted', 'desigaane', '7')).rejects.toThrow('DesiGaane is not enabled')
  })
})

describe('crosspost submit', () => {
  it('uploads the source torrent pointed at the target, once, with the credit above the description', async () => {
    const result = await service().submit(request)

    expect(result).toMatchObject({ ok: true, torrentId: 900, torrentUrl: 'https://dg.example/torrents.php?torrentid=900' })
    expect(target.upload).toHaveBeenCalledTimes(1)
    const [data, files] = target.upload.mock.calls[0] as unknown as [Record<string, unknown>, { torrentData: Uint8Array; logFiles?: unknown }]
    expect(String(data.release_desc)).toMatch(/^\[img\].*Cross-post of .*\nnotes$/s)
    expect(data).not.toHaveProperty('groupid')

    const meta = bencode.decode(files.torrentData) as unknown as TorrentMeta
    expect(new TextDecoder().decode(meta.announce)).toBe('https://announce.dg.example/pk/announce')
    expect(new TextDecoder().decode(meta.info.source)).toBe('DG')
    expect(meta).not.toHaveProperty('announce-list')
  })

  it('never sends a made-up log when the real one is not on this computer', async () => {
    const result = await service().submit(request)
    const [, files] = target.upload.mock.calls[0] as unknown as [unknown, { logFiles?: unknown }]
    expect(files.logFiles).toBeUndefined()
    expect(result.ok && result.warnings.join(' ')).toContain('rip logs were not found')
  })

  it('adds to the chosen group', async () => {
    await service().submit({ ...request, groupId: 55 })
    const [data] = target.upload.mock.calls[0] as unknown as [Record<string, unknown>]
    expect(data.groupid).toBe(55)
  })

  it('stops before any tracker call when a fresh health check fails', async () => {
    health.fresh = false
    health.checked = [
      { id: 'trackers:redacted:api', name: 'Redacted API', group: 'Trackers', status: 'available' },
      { id: 'trackers:redacted:session', name: 'Redacted Session', group: 'Trackers', status: 'available' },
      { id: 'trackers:desigaane:api', name: 'DesiGaane API', group: 'Trackers', status: 'failing', detail: 'bad key' },
      { id: 'trackers:desigaane:session', name: 'DesiGaane Session', group: 'Trackers', status: 'available' }
    ]

    const result = await service().submit(request)

    expect(result).toEqual({ ok: false, error: expect.stringContaining('DesiGaane API: bad key') })
    expect(source.client.torrent).not.toHaveBeenCalled()
    expect(target.upload).not.toHaveBeenCalled()
  })

  it('reports problems after the upload as warnings, not as a failed upload', async () => {
    const cfg = config()
    cfg.directories.torrents = '/dev/null/not-a-folder'
    const result = await service(cfg).submit(request)
    expect(result.ok).toBe(true)
    expect(result.ok && result.warnings.join(' ')).toContain('do not upload again')
  })
})
