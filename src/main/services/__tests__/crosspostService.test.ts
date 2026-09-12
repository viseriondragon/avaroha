import { beforeEach, describe, expect, it, vi } from 'vitest'
import bencode from 'bencode'
import type { Config } from '@shared/types/config'
import type { CrosspostSubmitRequest } from '@shared/types/crosspost'

const mocks = vi.hoisted(() => ({
  createTrackers: vi.fn(),
  mapSourceToPreview: vi.fn(),
  buildCrosspostBanner: vi.fn(() => 'banner'),
  buildCrosspostReleaseDesc: vi.fn(() => 'desc'),
  buildCrosspostUploadData: vi.fn(() => ({})),
  parseSourceTorrentId: vi.fn(),
  locateReleaseFolder: vi.fn(),
  createTorrent: vi.fn(),
  writeTorrentFile: vi.fn(),
  torrentFilePath: vi.fn(() => '/torrents/Album [RED].torrent'),
  infoHash: vi.fn(() => 'a'.repeat(40)),
  createQBittorrentClient: vi.fn(),
  enumerateReleaseFiles: vi.fn()
}))

vi.mock('@main/core/tools/trackers', () => ({
  createTrackers: mocks.createTrackers
}))
vi.mock('@main/core/crosspost/map', () => ({
  mapSourceToPreview: mocks.mapSourceToPreview,
  buildCrosspostBanner: mocks.buildCrosspostBanner,
  buildCrosspostReleaseDesc: mocks.buildCrosspostReleaseDesc,
  buildCrosspostUploadData: mocks.buildCrosspostUploadData,
  parseSourceTorrentId: mocks.parseSourceTorrentId
}))
vi.mock('@main/core/crosspost/locate', () => ({
  locateReleaseFolder: mocks.locateReleaseFolder
}))
vi.mock('@main/core/tools/torrent/createTorrent', () => ({
  createTorrent: mocks.createTorrent,
  writeTorrentFile: mocks.writeTorrentFile,
  torrentFilePath: mocks.torrentFilePath,
  infoHash: mocks.infoHash
}))
vi.mock('@main/core/tools/torrentClient/qbittorrent', () => ({
  createQBittorrentClient: mocks.createQBittorrentClient
}))
vi.mock('@main/core/tools/releaseFiles', () => ({
  enumerateReleaseFiles: mocks.enumerateReleaseFiles
}))

import { CrosspostService } from '@main/services/crosspostService'

function config(): Config {
  return {
    torrentClient: { enabled: false, category: '', savePath: '' },
    directories: { seeding: '', torrents: '/torrents' },
    trackers: {}
  } as unknown as Config
}

const request: CrosspostSubmitRequest = {
  sourceTrackerId: 'orpheus',
  targetTrackerId: 'redacted',
  sourceTorrentId: 42,
  releaseTypeId: 1,
  releaseDescription: 'notes',
  rehostCover: false,
  addToClient: false
}

function setup() {
  const upload = vi.fn(async () => ({ torrentId: 777, groupId: 12 }))
  const sourceClient = {
    siteUrl: 'https://ops.example',
    torrent: vi.fn(async () => ({
      torrent: {
        userId: 1,
        username: 'someone',
        fileList: '01 - One.flac{{{1000}}}|||02 - Two.flac{{{2000}}}'
      }
    })),
    authenticate: vi.fn(async () => ({ id: 1, authkey: 'ak', passkey: 'pk' }))
  }
  const targetClient = {
    siteUrl: 'https://red.example',
    announce: 'https://red.example/announce',
    authenticate: vi.fn(async () => ({ id: 2, authkey: 'ak2', passkey: 'pk2' })),
    upload
  }
  mocks.createTrackers.mockReturnValue([
    { id: 'orpheus', name: 'Orpheus', client: sourceClient },
    { id: 'redacted', name: 'Redacted', client: targetClient }
  ])
  mocks.mapSourceToPreview.mockReturnValue({
    releaseFolderName: 'Album (2020) [FLAC]',
    coverUrl: '',
    hasLog: false
  })
  mocks.locateReleaseFolder.mockResolvedValue('/data/Album (2020) [FLAC]')
  mocks.createTorrent.mockResolvedValue({ data: new Uint8Array([1, 2, 3]), meta: { info: {} } })
  // Local files matching the source fileList by name + size.
  mocks.enumerateReleaseFiles.mockResolvedValue([
    { relativePath: '01 - One.flac', size: 1000 },
    { relativePath: '02 - Two.flac', size: 2000 }
  ])

  const service = new CrosspostService({ getConfig: config })
  return { service, upload, targetClient }
}

describe('CrosspostService.submit save/seed failures after a confirmed upload', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('reports success with a warning when saving the .torrent fails after upload', async () => {
    const { service, upload } = setup()
    mocks.writeTorrentFile.mockRejectedValue(new Error('ENOSPC: no space left on device'))

    const result = await service.submit(request)

    expect(upload).toHaveBeenCalledOnce()
    expect(result.ok).toBe(true)
    if (!result.ok) throw new Error('expected ok result')
    expect(result.torrentId).toBe(777)
    expect(result.savedTorrentPath).toBeNull()
    expect(result.warnings.some((w) => w.includes('ENOSPC'))).toBe(true)
    expect(result.warnings.some((w) => w.toLowerCase().includes('do not re-upload'))).toBe(true)
  })

  it('returns the saved path and no warning on the happy path', async () => {
    const { service } = setup()
    mocks.writeTorrentFile.mockResolvedValue(undefined)

    const result = await service.submit(request)

    expect(result.ok).toBe(true)
    if (!result.ok) throw new Error('expected ok result')
    expect(result.savedTorrentPath).toBe('/torrents/Album [RED].torrent')
    expect(result.warnings).toEqual([])
  })

  it('still fails when the upload itself throws', async () => {
    const { service, upload } = setup()
    upload.mockRejectedValue(new Error('tracker rejected'))

    const result = await service.submit(request)

    expect(result.ok).toBe(false)
    if (result.ok) throw new Error('expected failure')
    expect(result.error).toContain('tracker rejected')
  })
})

describe('CrosspostService.submit local content verification', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('aborts before uploading when a local file size differs (retagged / incomplete)', async () => {
    const { service, upload } = setup()
    mocks.enumerateReleaseFiles.mockResolvedValue([
      { relativePath: '01 - One.flac', size: 1000 },
      { relativePath: '02 - Two.flac', size: 2048 } // retagged: size drifted
    ])

    const result = await service.submit(request)

    expect(result.ok).toBe(false)
    if (result.ok) throw new Error('expected failure')
    expect(result.error).toContain('does not match the source torrent')
    expect(upload).not.toHaveBeenCalled()
  })

  it('aborts when a source file is missing locally', async () => {
    const { service, upload } = setup()
    mocks.enumerateReleaseFiles.mockResolvedValue([
      { relativePath: '01 - One.flac', size: 1000 }
    ])

    const result = await service.submit(request)

    expect(result.ok).toBe(false)
    if (result.ok) throw new Error('expected failure')
    expect(upload).not.toHaveBeenCalled()
  })

  it('proceeds but warns when names differ though all sizes match', async () => {
    const { service, upload } = setup()
    mocks.enumerateReleaseFiles.mockResolvedValue([
      { relativePath: 'A1. One.flac', size: 1000 },
      { relativePath: 'A2. Two.flac', size: 2000 }
    ])

    const result = await service.submit(request)

    expect(upload).toHaveBeenCalledOnce()
    expect(result.ok).toBe(true)
    if (!result.ok) throw new Error('expected ok result')
    expect(result.warnings.some((w) => w.includes('differ from the source torrent'))).toBe(true)
  })

  it('warns but proceeds when the source reported no file list', async () => {
    const { service, upload } = setup()
    upload.mockClear()
    // Source without a fileList.
    mocks.createTrackers.mockReturnValueOnce([
      {
        id: 'orpheus',
        name: 'Orpheus',
        client: {
          siteUrl: 'https://ops.example',
          torrent: vi.fn(async () => ({ torrent: { userId: 1, username: 'someone' } })),
          authenticate: vi.fn(async () => ({ id: 1, authkey: 'ak', passkey: 'pk' }))
        }
      },
      {
        id: 'redacted',
        name: 'Redacted',
        client: {
          siteUrl: 'https://red.example',
          announce: 'https://red.example/announce',
          authenticate: vi.fn(async () => ({ id: 2, authkey: 'ak2', passkey: 'pk2' })),
          upload
        }
      }
    ])

    const result = await service.submit(request)

    expect(result.ok).toBe(true)
    if (!result.ok) throw new Error('expected ok result')
    expect(result.warnings.some((w) => w.includes('did not report a file list'))).toBe(true)
    expect(upload).toHaveBeenCalledOnce()
  })

  it('accepts a folder whose files all match by size', async () => {
    const { service, upload } = setup()

    const result = await service.submit(request)

    expect(upload).toHaveBeenCalledOnce()
    expect(result.ok).toBe(true)
    if (!result.ok) throw new Error('expected ok result')
    expect(result.warnings).toEqual([])
  })
})

describe('CrosspostService.submit rewrite fallback (no local files)', () => {
  const enc = new TextEncoder()

  beforeEach(() => {
    vi.clearAllMocks()
    vi.unstubAllGlobals()
  })

  it('strips the source announce-list so no source passkey survives', async () => {
    const upload = vi.fn(async () => ({ torrentId: 555, groupId: 9 }))
    const sourceAnnounce = 'https://ops.example/SOURCE_PASSKEY/announce'
    mocks.createTrackers.mockReturnValue([
      {
        id: 'orpheus',
        name: 'Orpheus',
        client: {
          siteUrl: 'https://ops.example',
          torrent: vi.fn(async () => ({ torrent: { userId: 1, username: 'someone' } })),
          authenticate: vi.fn(async () => ({ id: 1, authkey: 'ak', passkey: 'pk' }))
        }
      },
      {
        id: 'redacted',
        name: 'Redacted',
        client: {
          siteUrl: 'https://red.example',
          announce: 'https://red.example/announce',
          authenticate: vi.fn(async () => ({ id: 2, authkey: 'ak2', passkey: 'TARGET_PASSKEY' })),
          upload
        }
      }
    ])
    mocks.mapSourceToPreview.mockReturnValue({
      releaseFolderName: 'Album (2020) [FLAC]',
      coverUrl: '',
      hasLog: false
    })
    // No local data anywhere, so the rewrite fallback runs.
    mocks.locateReleaseFolder.mockResolvedValue(null)

    // A source .torrent carrying an announce-list with the source passkey.
    const sourceTorrent = bencode.encode({
      announce: enc.encode(sourceAnnounce),
      'announce-list': [[enc.encode(sourceAnnounce)]],
      comment: enc.encode('from OPS'),
      info: {
        name: enc.encode('Album'),
        'piece length': 16384,
        pieces: new Uint8Array(20),
        length: 1000,
        source: enc.encode('OPS')
      }
    }) as unknown as Uint8Array
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(sourceTorrent, { status: 200 }))
    )

    const config = (): Config =>
      ({
        torrentClient: { enabled: false, category: '', savePath: '' },
        directories: { seeding: '', torrents: '' },
        trackers: { redacted: { announceUrl: 'red.example' } }
      }) as unknown as Config

    const service = new CrosspostService({ getConfig: config })
    const result = await service.submit(request)

    expect(result.ok).toBe(true)
    expect(upload).toHaveBeenCalledOnce()

    const call = upload.mock.calls[0] as unknown as [unknown, { torrentData: Uint8Array }]
    const sent = call[1].torrentData
    const decoded = bencode.decode(sent) as Record<string, unknown>
    const text = (v: unknown): string =>
      v instanceof Uint8Array ? new TextDecoder().decode(v) : Buffer.isBuffer(v) ? v.toString() : String(v)

    // The leaking field is gone entirely.
    expect('announce-list' in decoded).toBe(false)
    // The single announce points at the target with the target passkey only.
    expect(text(decoded.announce)).toBe('https://red.example/TARGET_PASSKEY/announce')
    expect(text(decoded.announce)).not.toContain('SOURCE_PASSKEY')
    expect(text(decoded.announce)).not.toContain('ops.example')
  })
})
