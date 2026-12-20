import bencode from 'bencode'
import { describe, expect, it } from 'vitest'
import type { TorrentMeta } from '@main/core/tools/torrent/createTorrent'
import {
  buildCrosspostBanner,
  buildCrosspostReleaseDesc,
  buildCrosspostUploadData,
  extractArtists,
  mapSourceToPreview,
  parseSourceTorrentId,
  rewriteTorrentForTarget,
  sourceLinkMatchesTracker,
  sourceLogPaths,
  uploaderLabel
} from '../map'

describe('source links', () => {
  it('reads a torrent ID from a permalink or a bare number', () => {
    expect(parseSourceTorrentId('https://ops.example/torrents.php?id=5&torrentid=1234')).toBe(1234)
    expect(parseSourceTorrentId('  9987 ')).toBe(9987)
    expect(parseSourceTorrentId('')).toBeNull()
    expect(parseSourceTorrentId('https://ops.example/torrents.php?id=5')).toBeNull()
    expect(parseSourceTorrentId('not-a-number')).toBeNull()
  })

  it('accepts only links from the chosen source tracker', () => {
    expect(sourceLinkMatchesTracker('https://ops.example/torrents.php?torrentid=1', 'ops.example')).toBe(true)
    expect(sourceLinkMatchesTracker('https://red.example/torrents.php?torrentid=1', 'ops.example')).toBe(false)
    expect(sourceLinkMatchesTracker('1234', 'ops.example')).toBe(true)
  })
})

describe('extractArtists', () => {
  it('flattens roles into ordered name and importance pairs', () => {
    expect(extractArtists({
      artists: [{ id: 1, name: 'Main' }],
      with: [{ id: 2, name: 'Guest' }],
      producer: [{ id: 3, name: 'Prod' }]
    })).toEqual([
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
    releaseType: 10,
    recordLabel: 'Label',
    catalogueNumber: 'CAT-1',
    tags: ['rock', 'indie pop'],
    wikiImage: 'https://images.example/cover.jpg',
    bbBody: '[b]album desc[/b]',
    musicInfo: { artists: [{ id: 1, name: 'A &amp; B' }], with: [], producer: [] }
  },
  torrent: {
    id: 777,
    filePath: 'A - The Album (2001) [WEB FLAC]',
    fileList: '01 Song.flac{{{1000}}}|||Rip &amp; Log.log{{{20}}}|||CD2/Disc 2.log{{{21}}}',
    userId: 55,
    username: 'seeder',
    description: 'ripped by me',
    format: 'FLAC',
    media: 'BD',
    encoding: 'Lossless',
    remasterYear: 0,
    remasterTitle: '',
    remasterRecordLabel: '',
    remasterCatalogueNumber: '',
    scene: false,
    hasLog: true
  }
}

describe('mapSourceToPreview', () => {
  it('maps an OPS source for RED', () => {
    const p = mapSourceToPreview(SOURCE_RESPONSE, 'orpheus', 'redacted', 'https://ops.example/torrents.php?torrentid=777')
    expect(p).toMatchObject({
      title: 'The & Album',
      artists: [{ name: 'A & B', importance: 1 }],
      releaseTypeId: 17,
      releaseTypeName: 'Demo',
      media: 'Blu-Ray',
      tags: 'rock, indie.pop',
      coverUrl: 'https://images.example/cover.jpg',
      remasterYear: 2001,
      remasterRecordLabel: 'Label',
      remasterCatalogueNumber: 'CAT-1',
      sourceTorrentUrl: 'https://ops.example/torrents.php?torrentid=777',
      releaseFolderName: 'A - The Album (2001) [WEB FLAC]'
    })
  })

  it('lists only the logs the source torrent holds', () => {
    expect(sourceLogPaths(SOURCE_RESPONSE)).toEqual(['Rip & Log.log', 'CD2/Disc 2.log'])
    expect(sourceLogPaths({ torrent: {} })).toEqual([])
  })
})

describe('buildCrosspostBanner', () => {
  it('credits the source uploader and links the torrent in its group', () => {
    expect(buildCrosspostBanner({
      sourceTrackerId: 'orpheus',
      sourceSiteUrl: 'https://ops.example/',
      sourceTorrentId: 777,
      sourceGroupId: 42,
      sourceUserId: 55,
      uploaderLabel: 'seeder'
    })).toBe(
      '[img]https://i.ibb.co/bMF1b2fx/cross-post.png[/img] ' +
        '[color=blue][b]Cross-post of [/b][/color]' +
        '[url=https://ops.example/user.php?id=55][color=red][b]seeder[/b][/color][/url]' +
        "[color=blue][b]'s OPS [/b][/color]" +
        '[url=https://ops.example/torrents.php?id=42&torrentid=777#torrent777][color=red][b]upload[/b][/color][/url]\n' +
        '[hr] [img]https://i.ibb.co/xKhqGPv3/avaroha-logo.png[/img] ' +
        '[b] Uploaded with [color=pink] [url=https://github.com/viseriondragon/avaroha] Avaroha [/url] [/color] [/b]'
    )
  })

  it('says "my" for the user\'s own upload', () => {
    expect(uploaderLabel(SOURCE_RESPONSE, 55)).toBe('my')
    expect(uploaderLabel(SOURCE_RESPONSE, 9)).toBe('seeder')
    const banner = buildCrosspostBanner({
      sourceTrackerId: 'desigaane',
      sourceSiteUrl: 'https://dg.example',
      sourceTorrentId: 5,
      sourceUserId: 9,
      uploaderLabel: 'my'
    })
    expect(banner).toContain('[b]my[/b][/color][/url][color=blue][b] DG [/b][/color]')
    expect(banner).toContain('[url=https://dg.example/torrents.php?torrentid=5]')
  })

  it('puts the banner above the description, or alone', () => {
    expect(buildCrosspostReleaseDesc('BANNER', 'body')).toBe('BANNER\nbody')
    expect(buildCrosspostReleaseDesc('BANNER', '   ')).toBe('BANNER')
  })
})

describe('buildCrosspostUploadData', () => {
  const preview = mapSourceToPreview(SOURCE_RESPONSE, 'orpheus', 'redacted', '')

  it('sends the artists and the edited fields', () => {
    const data = buildCrosspostUploadData(preview, {
      releaseTypeId: 17,
      releaseDescription: 'DESC',
      coverUrl: 'https://images.example/x.jpg',
      groupId: null
    })
    expect(data).toMatchObject({
      'artists[]': ['A & B'],
      'importance[]': [1],
      releasetype: 17,
      release_desc: 'DESC',
      image: 'https://images.example/x.jpg',
      remaster: true,
      tags: 'rock, indie.pop'
    })
    expect(data).not.toHaveProperty('groupid')
  })

  it('adds the torrent to an existing group', () => {
    const data = buildCrosspostUploadData(preview, { releaseTypeId: 17, releaseDescription: '', coverUrl: '', groupId: 99 })
    expect(data.groupid).toBe(99)
  })
})

describe('rewriteTorrentForTarget', () => {
  it('points the source torrent at the target and drops the source passkey', () => {
    const source = Uint8Array.from(bencode.encode({
      announce: 'https://source.example/secret/announce',
      'announce-list': [['https://source.example/secret/announce']],
      comment: 'https://source.example/torrents.php?torrentid=1',
      info: { name: 'Album', 'piece length': 16384, pieces: new Uint8Array(20), length: 1, source: 'OPS' }
    }))

    const rewritten = bencode.decode(rewriteTorrentForTarget(source, 'https://target.example/pk/announce', 'DG')) as unknown as TorrentMeta
    const text = (value: unknown) => new TextDecoder().decode(value as Uint8Array)
    expect(text(rewritten.announce)).toBe('https://target.example/pk/announce')
    expect(text(rewritten.info.source)).toBe('DG')
    expect(text(rewritten.info.name)).toBe('Album')
    expect(rewritten).not.toHaveProperty('announce-list')
    expect(rewritten).not.toHaveProperty('comment')
  })
})
