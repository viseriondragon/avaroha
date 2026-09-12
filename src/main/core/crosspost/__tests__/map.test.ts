import { describe, expect, it } from 'vitest'
import {
  buildCrosspostBanner,
  buildCrosspostReleaseDesc,
  buildCrosspostUploadData,
  extractArtists,
  mapSourceToPreview,
  parseSourceTorrentId
} from '../map'

describe('parseSourceTorrentId', () => {
  it('reads a torrentid from a permalink', () => {
    expect(parseSourceTorrentId('https://orpheus.network/torrents.php?id=5&torrentid=1234')).toBe(1234)
  })
  it('reads a bare numeric id', () => {
    expect(parseSourceTorrentId('  9987 ')).toBe(9987)
  })
  it('rejects unparseable input', () => {
    expect(parseSourceTorrentId('')).toBeNull()
    expect(parseSourceTorrentId('https://orpheus.network/torrents.php?id=5')).toBeNull()
    expect(parseSourceTorrentId('not-a-number')).toBeNull()
  })
})

describe('extractArtists', () => {
  it('flattens roles into ordered name/importance pairs', () => {
    const artists = extractArtists({
      artists: [{ id: 1, name: 'Main' }],
      with: [{ id: 2, name: 'Guest' }],
      producer: [{ id: 3, name: 'Prod' }]
    })
    expect(artists).toEqual([
      { name: 'Main', importance: 1 },
      { name: 'Guest', importance: 2 },
      { name: 'Prod', importance: 7 }
    ])
  })
})

const SOURCE_RESPONSE = {
  group: {
    id: 42,
    name: 'The &amp; Album',
    year: 2001,
    releaseType: 10, // OPS Demo
    recordLabel: 'Label',
    catalogueNumber: 'CAT-1',
    tags: ['rock', 'indie'],
    wikiImage: 'https://ptpimg.me/cover.jpg',
    bbBody: '[b]album desc[/b]',
    musicInfo: { artists: [{ id: 1, name: 'A &amp; B' }], with: [], producer: [] }
  },
  torrent: {
    id: 777,
    filePath: 'A - The Album (2001) [WEB FLAC]',
    userId: 55,
    username: 'seeder',
    description: 'ripped by me',
    format: 'FLAC',
    media: 'WEB',
    encoding: 'Lossless',
    remasterYear: 0,
    remasterTitle: '',
    remasterRecordLabel: '',
    remasterCatalogueNumber: '',
    scene: false,
    hasLog: false
  }
}

describe('mapSourceToPreview', () => {
  it('maps an OPS source to a RED-ready preview', () => {
    const p = mapSourceToPreview(SOURCE_RESPONSE, 'orpheus', 'redacted', 'https://orpheus.network/')
    expect(p.title).toBe('The & Album') // HTML entity decoded
    expect(p.artists).toEqual([{ name: 'A & B', importance: 1 }])
    expect(p.releaseTypeId).toBe(17) // OPS Demo (10) -> RED Demo (17)
    expect(p.releaseTypeName).toBe('Demo')
    expect(p.tags).toEqual(['rock', 'indie'])
    expect(p.coverUrl).toBe('https://ptpimg.me/cover.jpg')
    expect(p.remasterYear).toBe(2001) // falls back to group year
    expect(p.remasterRecordLabel).toBe('Label')
    expect(p.sourceTorrentUrl).toBe('https://orpheus.network/torrents.php?torrentid=777')
    expect(p.alreadyOnTarget).toBe(false)
    expect(p.locatedFolder).toBeNull()
  })

  it('flags a release whose description already mentions the target tracker', () => {
    const withRef = {
      ...SOURCE_RESPONSE,
      torrent: { ...SOURCE_RESPONSE.torrent, description: 'cross-post from RED' }
    }
    const p = mapSourceToPreview(withRef, 'orpheus', 'redacted', 'https://orpheus.network')
    expect(p.alreadyOnTarget).toBe(true)
  })
})

describe('buildCrosspostBanner', () => {
  it('credits the source uploader and links the Avaroha project', () => {
    const banner = buildCrosspostBanner({
      sourceTrackerId: 'orpheus',
      sourceSiteUrl: 'https://orpheus.network',
      sourceTorrentId: 777,
      sourceUserId: 55,
      uploaderLabel: 'seeder'
    })
    expect(banner).toBe(
      '[img]https://i.ibb.co/bMF1b2fx/cross-post.png[/img] ' +
        '[color=blue][b]Cross-post of [/b][/color]' +
        '[url=https://orpheus.network/user.php?id=55][color=red][b]seeder[/b][/color][/url]' +
        "[color=blue][b]'s OPS [/b][/color]" +
        '[url=https://orpheus.network/torrents.php?torrentid=777][color=red][b]upload[/b][/color][/url]\n' +
        '[hr] [img]https://i.ibb.co/xKhqGPv3/avaroha-logo.png[/img] ' +
        '[b] Uploaded with [color=pink] [url=https://github.com/viseriondragon/avaroha] Avaroha [/url] [/color] [/b]'
    )
  })

  it('drops the possessive for the current user (my)', () => {
    const banner = buildCrosspostBanner({
      sourceTrackerId: 'orpheus',
      sourceSiteUrl: 'https://orpheus.network',
      sourceTorrentId: 5,
      sourceUserId: 9,
      uploaderLabel: 'my'
    })
    expect(banner).toContain(
      '[url=https://orpheus.network/user.php?id=9][color=red][b]my[/b][/color][/url][color=blue][b] OPS [/b][/color]'
    )
    expect(banner).not.toContain("'s")
  })

  it('uses a precise deep link when a source group id is known', () => {
    const banner = buildCrosspostBanner({
      sourceTrackerId: 'redacted',
      sourceSiteUrl: 'https://redacted.sh',
      sourceTorrentId: 6064414,
      sourceGroupId: 2686313,
      sourceUserId: 32645,
      uploaderLabel: 'zn'
    })
    expect(banner).toContain(
      '[url=https://redacted.sh/torrents.php?id=2686313&torrentid=6064414#torrent6064414]'
    )
    expect(banner).toContain('[b]zn[/b]')
  })
})

describe('buildCrosspostReleaseDesc', () => {
  it('prepends the banner, and omits the blank body', () => {
    expect(buildCrosspostReleaseDesc('BANNER', 'body')).toBe('BANNER\nbody')
    expect(buildCrosspostReleaseDesc('BANNER', '   ')).toBe('BANNER')
  })
})

describe('buildCrosspostUploadData', () => {
  it('produces artists[]/importance[] and the edited overrides', () => {
    const p = mapSourceToPreview(SOURCE_RESPONSE, 'orpheus', 'redacted', 'https://orpheus.network')
    const data = buildCrosspostUploadData(p, {
      releaseTypeId: 17,
      releaseDescription: 'DESC',
      coverUrl: 'https://i.ibb.co/x.jpg'
    })
    expect(data['artists[]']).toEqual(['A & B'])
    expect(data['importance[]']).toEqual([1])
    expect(data.releasetype).toBe(17)
    expect(data.release_desc).toBe('DESC')
    expect(data.image).toBe('https://i.ibb.co/x.jpg')
    expect(data.remaster).toBe(true)
    expect(data.media).toBe('WEB')
  })
})
