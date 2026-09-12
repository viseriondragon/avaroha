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

export const TIDAL_NAME = 'Tidal'
const TIDAL_API = 'https://api.tidal.com/v1'
// Public web-player token used by Tidal's own site and many clients. If Tidal
// rotates it, search stops working and the token here must be refreshed.
const TIDAL_TOKEN = 'CzET4vdadNUFQ5JU'
const TIDAL_COUNTRY = 'US'

function tidalHeaders(): Record<string, string> {
  return { 'x-tidal-token': TIDAL_TOKEN }
}

export function createTidalProvider(timeoutMs: number): Provider {
  return {
    name: TIDAL_NAME,
    releaseIDFromURL: tidalReleaseIDFromURL,
    async healthcheck(signal) {
      await fetchJSON(`${TIDAL_API}/search`, {
        query: { query: 'test', limit: '1', countryCode: TIDAL_COUNTRY, types: 'ALBUMS' },
        headers: tidalHeaders(),
        signal,
        timeoutMs
      })
    },
    async searchReleases(search, limit, signal) {
      const response = await fetchJSON<{ albums?: { items?: Array<Record<string, unknown>> } }>(
        `${TIDAL_API}/search`,
        {
          query: {
            query: search,
            limit: String(Math.min(limit, 25)),
            countryCode: TIDAL_COUNTRY,
            types: 'ALBUMS'
          },
          headers: tidalHeaders(),
          signal,
          timeoutMs
        }
      )
      const results: ReleaseResult[] = []
      for (const album of response.albums?.items ?? []) {
        const raw = mapValue(album)
        if (raw.id == null) continue
        const artist = tidalArtistNames(raw).join(', ')
        const title = toString(raw.title)
        const trackCount = Number(raw.numberOfTracks) || undefined
        results.push({
          id: raw.id,
          ident: {
            artist,
            album: title,
            year: parseYear(toString(raw.releaseDate)),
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
      const id = toString(releaseID) || releaseIDFromRawURL(releaseURL, tidalReleaseIDFromURL)
      if (!id) throw new Error('invalid Tidal URL')
      const album = await fetchJSON<Record<string, unknown>>(`${TIDAL_API}/albums/${id}`, {
        query: { countryCode: TIDAL_COUNTRY },
        headers: tidalHeaders(),
        signal,
        timeoutMs
      })
      try {
        const tracks = await fetchJSON<{ items?: unknown[] }>(`${TIDAL_API}/albums/${id}/tracks`, {
          query: { countryCode: TIDAL_COUNTRY, limit: '100' },
          headers: tidalHeaders(),
          signal,
          timeoutMs
        })
        album.__tracks = tracks.items ?? []
      } catch {
        /* album summary is enough for selection */
      }
      return album
    },
    mapRelease: mapTidalRelease,
    formatURL(releaseID, _releaseName, rawURL) {
      if (rawURL) return rawURL
      return `https://tidal.com/browse/album/${toString(releaseID)}`
    }
  }
}

function mapTidalRelease(raw: Record<string, unknown>, url: string): Release {
  const rawTitle = toString(raw.title)
  const title = stripFeaturedFromTitle(rawTitle) || rawTitle
  const artists = tidalArtists(raw)
  const year = parseYear(toString(raw.releaseDate))
  const label = parseCopyrightLabel(toString(raw.copyright))
  const tracks = mapTidalTracks(raw.__tracks)

  return {
    title,
    artists,
    year: year ? String(year) : undefined,
    groupYear: year ? String(year) : undefined,
    label: label || undefined,
    upc: toString(raw.upc) || undefined,
    releaseType: inferReleaseType('', title, tracks.length || Number(raw.numberOfTracks) || 0) || undefined,
    cover: tidalCover(toString(raw.cover)) || undefined,
    urls: url ? [url] : undefined,
    trackCount: tracks.length || Number(raw.numberOfTracks) || undefined,
    tracks,
    comment: TIDAL_NAME
  }
}

function mapTidalTracks(value: unknown): Track[] {
  const tracks: Track[] = []
  for (const entry of Array.isArray(value) ? value : []) {
    const track = mapValue(entry)
    tracks.push(
      applyFeaturedArtistsFromTitle({
        discNumber: toString(track.volumeNumber) || '1',
        trackNumber: toString(track.trackNumber) || String(tracks.length + 1),
        title: toString(track.title),
        artists: tidalArtists(track)
      })
    )
  }
  return tracks
}

function tidalArtists(raw: Record<string, unknown>): Artist[] {
  const { artists, add } = createProviderArtistList()
  const entries = Array.isArray(raw.artists) ? raw.artists : raw.artist ? [raw.artist] : []
  for (const entry of entries) {
    const name = toString(mapValue(entry).name)
    if (!name) continue
    for (const parsed of parseArtistCreditValues([name])) {
      add(parsed.name ?? '', parsed.role ?? '')
    }
  }
  return artists
}

function tidalArtistNames(raw: Record<string, unknown>): string[] {
  const entries = Array.isArray(raw.artists) ? raw.artists : raw.artist ? [raw.artist] : []
  return entries.map((entry) => toString(mapValue(entry).name)).filter(Boolean)
}

/** Tidal cover ids are dashed UUIDs; the image path uses slashes. */
function tidalCover(cover: string): string {
  if (!cover) return ''
  return `https://resources.tidal.com/images/${cover.replace(/-/g, '/')}/1280x1280.jpg`
}

function tidalReleaseIDFromURL(url: URL): string | null {
  if (!isPlainProviderURL(url, ['tidal.com', 'www.tidal.com', 'listen.tidal.com'])) return null
  const match = /\/album\/(\d+)/.exec(url.pathname)
  return match?.[1] ?? null
}
