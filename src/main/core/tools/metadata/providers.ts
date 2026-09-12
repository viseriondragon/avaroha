import type { Config } from '@shared/types/config'
import type { Provider } from './base'
import { APPLE_MUSIC_NAME, createAppleMusicProvider } from './appleMusic'
import { BANDCAMP_NAME, createBandcampProvider } from './bandcamp'
import { createDeezerProvider, DEEZER_NAME } from './deezer'
import { createDiscogsProvider, DISCOGS_NAME } from './discogs'
import { timeoutMsFromConfig } from './http'
import { createMusicBrainzProvider, MUSICBRAINZ_NAME } from './musicbrainz'
import { createQobuzProvider, QOBUZ_NAME } from './qobuz'
import { createTidalProvider, TIDAL_NAME } from './tidal'

export interface ProviderDefinition {
  name: string
  enabled: boolean
}

export function providerDefinitions(cfg: Config): ProviderDefinition[] {
  const m = cfg.metadataProviders
  return [
    { name: MUSICBRAINZ_NAME, enabled: m.musicBrainz.enabled },
    { name: DEEZER_NAME, enabled: m.deezer.enabled },
    { name: BANDCAMP_NAME, enabled: m.bandcamp.enabled },
    { name: DISCOGS_NAME, enabled: m.discogs.enabled },
    { name: APPLE_MUSIC_NAME, enabled: m.appleMusic.enabled },
    { name: TIDAL_NAME, enabled: m.tidal.enabled },
    { name: QOBUZ_NAME, enabled: m.qobuz.enabled }
  ]
}

export function createProviders(cfg: Config): Provider[] {
  const timeoutMs = timeoutMsFromConfig(cfg.metadataProviders.requestTimeoutSeconds)
  return [
    createMusicBrainzProvider(timeoutMs),
    createDeezerProvider(timeoutMs),
    createBandcampProvider(timeoutMs),
    createDiscogsProvider(cfg.metadataProviders.discogs.token, timeoutMs),
    createAppleMusicProvider(timeoutMs),
    createTidalProvider(timeoutMs),
    createQobuzProvider(cfg.metadataProviders.qobuz.token, timeoutMs)
  ]
}
