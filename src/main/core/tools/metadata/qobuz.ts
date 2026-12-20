import type { Provider, ReleaseResult } from './base'
import type { Artist, Release, Track } from '@shared/types'
import {
  applyFeaturedArtistsFromTitle,
  parseArtistCreditValues,
  stripFeaturedFromTitle
} from '@shared/tags/editor'
import {
  formatResult,
  isPlainProviderURL,
  mapValue,
  parseCopyrightLabel,
  parseYear,
  releaseIDFromRawURL,
  toString
} from './base'
import { fetchJSON } from './http'
import { createProviderArtistList, inferReleaseType } from './normalization'

export const QOBUZ_NAME = 'Qobuz'
const QOBUZ_API = 'https://www.qobuz.com/api.json/0.2'
// Public web-player app id. If Qobuz rotates it, requests 400/401 and this must
// be refreshed from their web bundle. The per-user auth token comes from config.
const QOBUZ_APP_ID = '798273057'

/** Qobuz needs a per-account auth token (Settings → Qobuz token). */
export function createQobuzProvider(token: string, timeoutMs: number): Provider {
  const authToken = token.trim()
  const headers = (): Record<string, string> => ({
    'X-App-Id': QOBUZ_APP_ID,
    ...(authToken ? { 'X-User-Auth-Token': authToken } : {})
  })
  const requireToken = (): void => {
    if (!authToken) throw new Error('Qobuz auth token is required')
  }

  return {
    name: QOBUZ_NAME,
    releaseIDFromURL: qobuzReleaseIDFromURL,
    async healthcheck(signal) {
      requireToken()
      await fetchJSON(`${QOBUZ_API}/album/search`, {
        query: { query: 'test', limit: '1', app_id: QOBUZ_APP_ID },
        headers: headers(),
        signal,
        timeoutMs
      })
    },
    async searchReleases(search, limit, signal) {
      requireToken()
      const response = await fetchJSON<{ albums?: { items?: Array<Record<string, unknown>> } }>(
        `${QOBUZ_API}/album/search`,
        {
          query: { query: search, limit: String(Math.min(limit, 25)), app_id: QOBUZ_APP_ID },
          headers: headers(),
          signal,
          timeoutMs
        }
      )
      const results: ReleaseResult[] = []
      for (const album of response.albums?.items ?? []) {
        const raw = mapValue(album)
        if (raw.id == null) continue
        const artist = toString(mapValue(raw.artist).name)
        const title = toString(raw.title)
        const trackCount = Number(raw.tracks_count) || undefined
        results.push({
          id: raw.id,
          ident: {
            artist,
            album: title,
            year: parseYear(toString(raw.release_date_original)),
            trackCount,
            source: 'WEB'
          },
          display: formatResult(artist, title, '', { trackCount })
        })
        if (results.length === limit) break
      }
      return results
    },
    async fetchData(releaseURL, releaseID, signal) {
      requireToken()
      const id = toString(releaseID) || releaseIDFromRawURL(releaseURL, qobuzReleaseIDFromURL)
      if (!id) throw new Error('invalid Qobuz URL')
      return fetchJSON<Record<string, unknown>>(`${QOBUZ_API}/album/get`, {
        query: { album_id: id, app_id: QOBUZ_APP_ID },
        headers: headers(),
        signal,
        timeoutMs
      })
    },
    mapRelease: mapQobuzRelease,
    formatURL(releaseID, _releaseName, rawURL) {
      if (rawURL) return rawURL
      return `https://www.qobuz.com/album/-/${toString(releaseID)}`
    }
  }
}

function mapQobuzRelease(raw: Record<string, unknown>, url: string): Release {
  const rawTitle = toString(raw.title)
  const title = stripFeaturedFromTitle(rawTitle) || rawTitle
  const artists = qobuzArtists(raw)
  const year = parseYear(toString(raw.release_date_original))
  const label = parseCopyrightLabel(toString(mapValue(raw.label).name)) || toString(mapValue(raw.label).name)
  const genre = toString(mapValue(raw.genre).name)
  const tracks = mapQobuzTracks(raw.tracks)
  const cover = toString(mapValue(raw.image).large ?? mapValue(raw.image).small)

  return {
    title,
    artists,
    year: year ? String(year) : undefined,
    groupYear: year ? String(year) : undefined,
    label: label || undefined,
    upc: toString(raw.upc) || undefined,
    genres: genre ? [genre] : undefined,
    releaseType: inferReleaseType('', title, tracks.length || Number(raw.tracks_count) || 0) || undefined,
    cover: cover || undefined,
    urls: url ? [url] : undefined,
    trackCount: tracks.length || Number(raw.tracks_count) || undefined,
    tracks,
    comment: QOBUZ_NAME
  }
}

function mapQobuzTracks(value: unknown): Track[] {
  const items = mapValue(value).items
  const tracks: Track[] = []
  for (const entry of Array.isArray(items) ? items : []) {
    const track = mapValue(entry)
    tracks.push(
      applyFeaturedArtistsFromTitle({
        discNumber: toString(track.media_number) || '1',
        trackNumber: toString(track.track_number) || String(tracks.length + 1),
        title: toString(track.title),
        artists: qobuzPerformer(track)
      })
    )
  }
  return tracks
}

function qobuzArtists(raw: Record<string, unknown>): Artist[] {
  const { artists, add } = createProviderArtistList()
  const entries = Array.isArray(raw.artists)
    ? raw.artists
    : raw.artist
      ? [raw.artist]
      : []
  for (const entry of entries) {
    const name = toString(mapValue(entry).name)
    if (!name) continue
    for (const parsed of parseArtistCreditValues([name])) {
      add(parsed.name ?? '', parsed.role ?? '')
    }
  }
  return artists
}

function qobuzPerformer(track: Record<string, unknown>): Artist[] {
  const name = toString(mapValue(track.performer).name)
  if (!name) return []
  const { artists, add } = createProviderArtistList()
  for (const parsed of parseArtistCreditValues([name])) {
    add(parsed.name ?? '', parsed.role ?? '')
  }
  return artists
}

function qobuzReleaseIDFromURL(url: URL): string | null {
  if (!isPlainProviderURL(url, ['qobuz.com', 'www.qobuz.com', 'open.qobuz.com', 'play.qobuz.com'])) {
    return null
  }
  const parts = url.pathname.split('/').filter(Boolean)
  const albumIdx = parts.lastIndexOf('album')
  const id = albumIdx >= 0 ? parts[parts.length - 1] : ''
  return id && /^[A-Za-z0-9]+$/.test(id) && id.toLowerCase() !== 'album' ? id : null
}
