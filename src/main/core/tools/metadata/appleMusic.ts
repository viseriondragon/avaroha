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

export const APPLE_MUSIC_NAME = 'Apple Music'
const ITUNES_API = 'https://itunes.apple.com'

interface AppleAlbum {
  collectionId?: number
  collectionName?: string
  artistName?: string
  releaseDate?: string
  trackCount?: number
}

/**
 * Apple Music via the free iTunes Search API — no key required. `search` finds
 * albums; `lookup` returns the album plus its songs in one call.
 */
export function createAppleMusicProvider(timeoutMs: number): Provider {
  return {
    name: APPLE_MUSIC_NAME,
    releaseIDFromURL: appleReleaseIDFromURL,
    async healthcheck(signal) {
      await fetchJSON(`${ITUNES_API}/search`, {
        query: { term: 'test', entity: 'album', limit: '1' },
        signal,
        timeoutMs
      })
    },
    async searchReleases(search, limit, signal) {
      const response = await fetchJSON<{ results?: AppleAlbum[] }>(`${ITUNES_API}/search`, {
        query: { term: search, entity: 'album', media: 'music', limit: String(Math.min(limit, 25)) },
        signal,
        timeoutMs
      })
      const results: ReleaseResult[] = []
      for (const album of response.results ?? []) {
        if (!album.collectionId) continue
        const artist = toString(album.artistName)
        const title = toString(album.collectionName)
        const trackCount = Number(album.trackCount) || undefined
        results.push({
          id: album.collectionId,
          ident: {
            artist,
            album: title,
            year: parseYear(toString(album.releaseDate)),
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
      const id = toString(releaseID) || releaseIDFromRawURL(releaseURL, appleReleaseIDFromURL)
      if (!id) throw new Error('invalid Apple Music URL')
      const response = await fetchJSON<{ results?: Array<Record<string, unknown>> }>(
        `${ITUNES_API}/lookup`,
        { query: { id, entity: 'song', limit: '200' }, signal, timeoutMs }
      )
      const results = response.results ?? []
      const album = results.find((r) => toString(r.wrapperType) === 'collection') ?? results[0] ?? {}
      const tracks = results.filter((r) => toString(r.wrapperType) === 'track')
      return { ...album, __tracks: tracks }
    },
    mapRelease: mapAppleRelease,
    formatURL(releaseID, _releaseName, rawURL) {
      if (rawURL) return rawURL
      return `https://music.apple.com/album/${toString(releaseID)}`
    }
  }
}

function mapAppleRelease(raw: Record<string, unknown>, url: string): Release {
  const rawTitle = toString(raw.collectionName ?? raw.collectionCensoredName)
  const title = stripFeaturedFromTitle(rawTitle) || rawTitle
  const artists = appleArtists(toString(raw.artistName))
  const year = parseYear(toString(raw.releaseDate))
  const label = parseCopyrightLabel(toString(raw.copyright))
  const tracks = mapAppleTracks(raw.__tracks)
  const cover = toString(raw.artworkUrl100 ?? raw.artworkUrl60).replace(
    /\/\d+x\d+bb\.(jpg|png)/,
    '/1200x1200bb.$1'
  )
  const trackCount = tracks.length || Number(raw.trackCount) || undefined

  return {
    title,
    artists,
    year: year ? String(year) : undefined,
    groupYear: year ? String(year) : undefined,
    label: label || undefined,
    genres: raw.primaryGenreName ? [toString(raw.primaryGenreName)] : undefined,
    releaseType: inferReleaseType('', title, trackCount ?? 0) || undefined,
    cover: cover || undefined,
    urls: url ? [url] : undefined,
    trackCount,
    tracks,
    comment: APPLE_MUSIC_NAME
  }
}

function mapAppleTracks(value: unknown): Track[] {
  const tracks: Track[] = []
  for (const entry of Array.isArray(value) ? value : []) {
    const track = mapValue(entry)
    tracks.push(
      applyFeaturedArtistsFromTitle({
        discNumber: toString(track.discNumber) || '1',
        trackNumber: toString(track.trackNumber) || String(tracks.length + 1),
        title: toString(track.trackName ?? track.trackCensoredName),
        artists: appleArtists(toString(track.artistName))
      })
    )
  }
  return tracks
}

function appleArtists(name: string): Artist[] {
  const { artists, add } = createProviderArtistList()
  for (const parsed of parseArtistCreditValues([name])) {
    add(parsed.name ?? '', parsed.role ?? '')
  }
  return artists
}

function appleReleaseIDFromURL(url: URL): string | null {
  if (!isPlainProviderURL(url, ['music.apple.com', 'itunes.apple.com'])) return null
  const match = /\/album\/(?:[^/]+\/)?(\d+)/.exec(url.pathname)
  if (match?.[1]) return match[1]
  const idParam = url.searchParams.get('id')
  return idParam && /^\d+$/.test(idParam) ? idParam : null
}
