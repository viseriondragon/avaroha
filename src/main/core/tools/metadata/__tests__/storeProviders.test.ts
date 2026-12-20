import { afterEach, describe, expect, it, vi } from 'vitest'
import { defaultConfig } from '@main/core/config/defaults'
import { createAppleMusicProvider } from '../appleMusic'
import { createQobuzProvider } from '../qobuz'
import { resolveMetadataUrl } from '../search'
import { createTidalProvider } from '../tidal'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function stubRoutes(routes: Record<string, unknown>) {
  const fetchMock = vi.fn(async (input: string | URL | Request, _init?: RequestInit) => {
    const url = new URL(String(input))
    const key = Object.keys(routes).find((path) => url.pathname.endsWith(path))
    const payload = key ? routes[key] : { error: 'not stubbed' }
    return {
      status: key ? 200 : 404,
      ok: Boolean(key),
      text: async () => JSON.stringify(payload),
      headers: { getSetCookie: () => [] }
    }
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function requestUrl(fetchMock: ReturnType<typeof stubRoutes>, index = 0): URL {
  return new URL(String(fetchMock.mock.calls[index]?.[0]))
}

describe('Apple Music provider', () => {
  const provider = createAppleMusicProvider(5000)

  it('searches albums on the iTunes API', async () => {
    const fetchMock = stubRoutes({
      '/search': {
        results: [
          { collectionId: 1440857781, collectionName: 'Laila Majnu', artistName: 'Niladri Kumar', releaseDate: '2018-08-24T07:00:00Z', trackCount: 9 },
          { collectionName: 'No id' }
        ]
      }
    })

    const results = await provider.searchReleases('Laila Majnu', 10)

    expect(requestUrl(fetchMock).searchParams.get('entity')).toBe('album')
    expect(results).toEqual([
      expect.objectContaining({
        id: 1440857781,
        ident: expect.objectContaining({ artist: 'Niladri Kumar', album: 'Laila Majnu', year: 2018, trackCount: 9, source: 'WEB' })
      })
    ])
  })

  it('maps an album and its songs from one lookup', async () => {
    stubRoutes({
      '/lookup': {
        results: [
          {
            wrapperType: 'collection',
            collectionName: 'Laila Majnu',
            artistName: 'Niladri Kumar & Joi Barua',
            releaseDate: '2018-08-24T07:00:00Z',
            copyright: '℗ 2018 Zee Music Company',
            primaryGenreName: 'Bollywood',
            artworkUrl100: 'https://is1.example/image/100x100bb.jpg',
            trackCount: 2
          },
          { wrapperType: 'track', trackName: 'Aahista (feat. Arijit Singh)', artistName: 'Niladri Kumar', discNumber: 1, trackNumber: 1 },
          { wrapperType: 'track', trackName: 'Hafiz Hafiz', artistName: 'Mohit Chauhan', discNumber: 1, trackNumber: 2 }
        ]
      }
    })

    const raw = await provider.fetchData('', '1440857781')
    const release = provider.mapRelease(raw, 'https://music.apple.com/in/album/laila-majnu/1440857781')

    expect(release).toMatchObject({
      title: 'Laila Majnu',
      year: '2018',
      genres: ['Bollywood'],
      cover: 'https://is1.example/image/1200x1200bb.jpg',
      trackCount: 2,
      comment: 'Apple Music'
    })
    expect(release.label).toContain('Zee Music')
    expect(release.tracks?.map((track) => track.title)).toEqual(['Aahista', 'Hafiz Hafiz'])
    expect(release.tracks?.[0]?.artists).toEqual(expect.arrayContaining([expect.objectContaining({ name: 'Arijit Singh' })]))
  })
})

describe('Tidal provider', () => {
  const provider = createTidalProvider(5000)

  it('searches with the web-player token and maps the album with its tracks', async () => {
    const fetchMock = stubRoutes({
      '/search': { albums: { items: [{ id: 95632478, title: 'Brahmastra', artists: [{ name: 'Pritam' }], releaseDate: '2022-09-09', numberOfTracks: 2 }] } },
      '/albums/95632478/tracks': { items: [{ title: 'Kesariya', trackNumber: 1, volumeNumber: 1, artists: [{ name: 'Arijit Singh' }] }, { title: 'Deva Deva', trackNumber: 2, volumeNumber: 1, artists: [{ name: 'Pritam' }] }] },
      '/albums/95632478': { id: 95632478, title: 'Brahmastra', artists: [{ name: 'Pritam' }], releaseDate: '2022-09-09', copyright: '℗ 2022 Sony Music', upc: '196589000001', numberOfTracks: 2, cover: 'aa-bb-cc' }
    })

    const results = await provider.searchReleases('Brahmastra', 10)
    expect(results.map((result) => result.id)).toEqual([95632478])
    expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get('x-tidal-token')).toBeTruthy()

    const release = provider.mapRelease(await provider.fetchData('', '95632478'), 'https://tidal.com/browse/album/95632478')
    expect(release).toMatchObject({
      title: 'Brahmastra',
      year: '2022',
      upc: '196589000001',
      cover: 'https://resources.tidal.com/images/aa/bb/cc/1280x1280.jpg',
      trackCount: 2,
      comment: 'Tidal'
    })
    expect(release.tracks?.map((track) => track.title)).toEqual(['Kesariya', 'Deva Deva'])
  })
})

describe('Qobuz provider', () => {
  it('needs the account token before any request', async () => {
    const fetchMock = stubRoutes({})
    await expect(createQobuzProvider(' ', 5000).searchReleases('x', 5)).rejects.toThrow('Qobuz auth token is required')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('searches and maps an album with the account token', async () => {
    const provider = createQobuzProvider('user-token', 5000)
    const fetchMock = stubRoutes({
      '/album/search': { albums: { items: [{ id: 'q1a2b3', title: 'Rockstar', artist: { name: 'A. R. Rahman' }, release_date_original: '2011-09-30', tracks_count: 1 }] } },
      '/album/get': {
        id: 'q1a2b3',
        title: 'Rockstar',
        artist: { name: 'A. R. Rahman' },
        release_date_original: '2011-09-30',
        label: { name: 'T-Series' },
        genre: { name: 'Soundtracks' },
        upc: '8902894352012',
        image: { large: 'https://static.example/cover_600.jpg' },
        tracks: { items: [{ title: 'Sadda Haq', track_number: 1, media_number: 1, performer: { name: 'Mohit Chauhan' } }] }
      }
    })

    expect((await provider.searchReleases('Rockstar', 5)).map((result) => result.id)).toEqual(['q1a2b3'])
    expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get('X-User-Auth-Token')).toBe('user-token')

    const release = provider.mapRelease(await provider.fetchData('', 'q1a2b3'), 'https://www.qobuz.com/album/-/q1a2b3')
    expect(release).toMatchObject({
      title: 'Rockstar',
      year: '2011',
      label: 'T-Series',
      genres: ['Soundtracks'],
      upc: '8902894352012',
      cover: 'https://static.example/cover_600.jpg',
      comment: 'Qobuz'
    })
    expect(release.tracks?.[0]).toMatchObject({ title: 'Sadda Haq', trackNumber: '1', discNumber: '1' })
  })
})

describe('release URL routing', () => {
  it.each([
    ['https://music.apple.com/in/album/laila-majnu/1440857781', 'Apple Music', '1440857781'],
    ['https://music.apple.com/album/1440857781', 'Apple Music', '1440857781'],
    ['https://tidal.com/album/95632478', 'Tidal', '95632478'],
    ['https://listen.tidal.com/album/95632478', 'Tidal', '95632478'],
    ['https://tidal.com/browse/album/95632478', 'Tidal', '95632478'],
    ['https://open.qobuz.com/album/q1a2b3', 'Qobuz', 'q1a2b3'],
    ['https://www.qobuz.com/in-en/album/rockstar-a-r-rahman/q1a2b3', 'Qobuz', 'q1a2b3'],
    ['https://artist.bandcamp.com/album/name', 'Bandcamp', undefined]
  ])('sends %s to %s', (url, provider, releaseId) => {
    const result = resolveMetadataUrl(defaultConfig(), url)
    expect(result).toMatchObject({ ok: true, selection: { provider } })
    if (releaseId && result.ok) expect(result.selection.releaseId).toContain(releaseId)
  })
})
