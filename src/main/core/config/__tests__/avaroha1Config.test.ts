import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { validate } from '@main/core/config'
import { loadConfig, mergeLoadedConfig, saveConfig } from '@main/core/config/store'
import { parseIpcArguments } from '@shared/ipc'
import { DEFAULT_ALBUM_TEMPLATE } from '@shared/upload/albumDescription'

const music = join(tmpdir(), 'avaroha-music')
const emptyTracker = {
  enabled: false,
  siteUrl: '',
  announceUrl: '',
  apiKey: '',
  sessionCookie: '',
  coverImageHost: ''
}

/** The shape of a real Avaroha 1.1.1 config.json, with made-up values. */
const avaroha1Config = {
  appearance: { theme: 'dark' },
  directories: {
    source: join(music, 'source'),
    torrents: join(music, 'torrents'),
    seeding: join(music, 'seeding')
  },
  tools: { sox: '', flac: '', metaflac: '', lame: '' },
  trackers: {
    redacted: { ...emptyTracker },
    orpheus: { ...emptyTracker },
    desigaane: {
      enabled: true,
      siteUrl: 'dg.example',
      announceUrl: 'announce.dg.example',
      apiKey: 'dg-api-key',
      sessionCookie: 'dg-session-cookie',
      coverImageHost: 'catbox'
    }
  },
  metadataProviders: {
    musicBrainz: { enabled: true },
    deezer: { enabled: true },
    bandcamp: { enabled: true },
    discogs: { enabled: false, token: '' },
    appleMusic: { enabled: true },
    tidal: { enabled: true },
    qobuz: { enabled: true, token: 'qobuz-token' },
    requestTimeoutSeconds: 10
  },
  imageHosts: {
    imgbb: { enabled: false, apiKey: '' },
    catbox: { enabled: true }
  },
  torrentClient: {
    enabled: true,
    url: 'http://192.168.1.20:8080',
    allowInsecureHTTP: true,
    useApiKey: false,
    apiKey: '',
    username: 'admin',
    password: 'qbt-password',
    category: 'music',
    useAutoTMM: true,
    savePath: '',
    startPaused: true
  },
  transfer: {
    enabled: false,
    host: '',
    port: 22,
    username: '',
    password: '',
    privateKeyPath: '',
    remotePath: ''
  },
  naming: {
    albumDescriptionTemplateId: 'peachfuzz',
    releaseFolderTemplate:
      '{artists} - {title} ({year}) [{format}] {{{label}, {provider}, {bitDepthRate}, {source}}}',
    trackFileTemplate: '{trackNumber}. {title}',
    useVariousArtistsTrackFileTemplate: true,
    variousArtistsTrackFileTemplate: '{trackNumber}. {artist} - {title}',
    multiDiscFolderTemplate: 'CD {discNumber}'
  },
  spectral: {
    imageHost: 'catbox',
    defaultSpectralIds: 'Random',
    defaultSpectralIdsForLossyMasters: 'All'
  },
  cleanup: {
    archiveDirectory: '',
    deleteOriginalFolder: false,
    deleteTemporaryFiles: false,
    deleteSpectralsAfterUpload: false
  },
  workflow: {
    confirmBeforeWrites: true,
    useUpcAsCatNo: true,
    autoRepairFlacIntegrity: false,
    keepExistingTagsByDefault: false
  }
}

/** 1.x keys that v2 replaces or drops on purpose. */
const REPLACED = new Set(['naming.albumDescriptionTemplateId', 'metadataProviders.tidal.enabled'])

function leaves(value: unknown, prefix = ''): Array<[string, unknown]> {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return Object.entries(value).flatMap(([key, child]) => leaves(child, prefix ? `${prefix}.${key}` : key))
  }
  return [[prefix, value]]
}

function lostSettings(cfg: unknown): string[] {
  const current = new Map(leaves(cfg))
  return leaves(avaroha1Config)
    .filter(([path, value]) => !REPLACED.has(path) && current.get(path) !== value)
    .map(([path]) => path)
}

describe('Avaroha 1.x config', () => {
  it('loads without losing a setting', () => {
    const cfg = mergeLoadedConfig(structuredClone(avaroha1Config))
    expect(lostSettings(cfg)).toEqual([])
    expect(cfg.descriptions.albumTemplate).toBe(DEFAULT_ALBUM_TEMPLATE)
    expect(validate(cfg)).toEqual([])
  })

  it('survives a save from the settings screen and a reload', async () => {
    const loaded = mergeLoadedConfig(structuredClone(avaroha1Config))
    const [fromRenderer] = parseIpcArguments('config:save', [loaded])
    expect(fromRenderer).toEqual(loaded)

    const dir = await mkdtemp(join(tmpdir(), 'avaroha-config-'))
    try {
      const path = join(dir, 'config.json')
      await saveConfig(path, fromRenderer)
      const reloaded = await loadConfig(path)
      expect(reloaded).toEqual(loaded)
      expect(lostSettings(reloaded)).toEqual([])
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
