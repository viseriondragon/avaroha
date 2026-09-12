import { trackerCode, type UploadTrackerId } from '@shared/trackers'
import { releaseTypesFor } from '@shared/upload/releaseTypes'
import {
  crosswalkReleaseType,
  normalizeMediaForTarget
} from '@shared/upload/crosspostReleaseTypes'
import type { CrosspostArtist, CrosspostPreview } from '@shared/types/crosspost'
import type { TrackerUploadData } from '@main/core/tools/trackers/types'
import { asArray, asRecord, decodeHtml } from '@main/core/tools/trackers/json'
import { avarohaCreditLine } from '@main/core/tools/upload/branding'

/** musicInfo role -> Gazelle importance id, mirroring redcurry.rb's artist_types. */
const ROLE_IMPORTANCE: Array<[string, number]> = [
  ['artists', 1],
  ['with', 2],
  ['remixedBy', 3],
  ['composers', 4],
  ['conductor', 5],
  ['dj', 6],
  ['producer', 7]
]

/** Accept a torrent permalink, a `torrentid=N` URL, or a bare numeric id. */
export function parseSourceTorrentId(input: string): number | null {
  const trimmed = input.trim()
  if (trimmed === '') return null
  const fromUrl = /[?&]torrentid=(\d+)/.exec(trimmed)
  if (fromUrl) return Number(fromUrl[1])
  if (/^\d+$/.test(trimmed)) return Number(trimmed)
  return null
}

function toNumber(value: unknown): number {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

function toText(value: unknown): string {
  return typeof value === 'string' ? decodeHtml(value) : ''
}

function releaseTypeName(trackerId: UploadTrackerId, id: number): string {
  const map = releaseTypesFor(trackerId)
  for (const [name, value] of Object.entries(map)) {
    if (value === id) return name
  }
  return 'Unknown'
}

/** Flatten musicInfo's role arrays into ordered (name, importance) pairs. */
export function extractArtists(musicInfo: unknown): CrosspostArtist[] {
  const info = asRecord(musicInfo)
  const artists: CrosspostArtist[] = []
  for (const [role, importance] of ROLE_IMPORTANCE) {
    for (const entry of asArray(info[role])) {
      const name = toText(asRecord(entry).name)
      if (name) artists.push({ name, importance })
    }
  }
  return artists
}

/**
 * Map a Gazelle `action=torrent` response into a target-ready preview. Pure:
 * the caller fills `locatedFolder` after probing the filesystem.
 */
export function mapSourceToPreview(
  rawSource: unknown,
  sourceTrackerId: UploadTrackerId,
  targetTrackerId: UploadTrackerId,
  sourceSiteUrl: string
): CrosspostPreview {
  const response = asRecord(rawSource)
  const group = asRecord(response.group)
  const torrent = asRecord(response.torrent)

  const sourceReleaseType = toNumber(group.releaseType)
  const releaseTypeId = crosswalkReleaseType(sourceReleaseType, sourceTrackerId, targetTrackerId)
  const media = normalizeMediaForTarget(String(torrent.media ?? ''), targetTrackerId)

  const sourceTorrentId = toNumber(torrent.id)
  const site = sourceSiteUrl.replace(/\/+$/, '')
  const albumDescription = toText(group.bbBody) || toText(group.wikiBBcode)
  const releaseDescription = toText(torrent.description)
  const targetCode = trackerCode(targetTrackerId)

  return {
    sourceTrackerId,
    targetTrackerId,
    sourceTorrentId,
    sourceGroupId: toNumber(group.id),
    sourceTorrentUrl: `${site}/torrents.php?torrentid=${sourceTorrentId}`,

    title: toText(group.name),
    artists: extractArtists(group.musicInfo),
    year: toNumber(group.year),

    releaseTypeId,
    releaseTypeName: releaseTypeName(targetTrackerId, releaseTypeId),

    format: String(torrent.format ?? ''),
    media,
    bitrate: String(torrent.encoding ?? ''),
    tags: asArray(group.tags).map((t) => String(t)).filter(Boolean),

    coverUrl: String(group.wikiImage ?? ''),
    albumDescription,
    releaseDescription,

    remasterYear: toNumber(torrent.remasterYear) || toNumber(group.year),
    remasterTitle: toText(torrent.remasterTitle),
    remasterRecordLabel: toText(torrent.remasterRecordLabel) || toText(group.recordLabel),
    remasterCatalogueNumber:
      toText(torrent.remasterCatalogueNumber) || toText(group.catalogueNumber),
    scene: torrent.scene === true,
    hasLog: torrent.hasLog === true,

    releaseFolderName: toText(torrent.filePath).replace(/‎+/g, ''),
    sourceUploader: String(torrent.username ?? ''),

    alreadyOnTarget: releaseDescription.includes(targetCode),
    locatedFolder: null
  }
}

/** Hosted image used in the cross-post credit banner. */
const CROSSPOST_ICON_URL = 'https://i.ibb.co/bMF1b2fx/cross-post.png'

/**
 * The two-line credit banner prepended to the target release description: a
 * "Cross-post of {uploader}'s {SRC} upload" line linking the source uploader and
 * torrent, then an "Uploaded with Avaroha" line linking the project. The source
 * torrent description follows below it.
 */
export function buildCrosspostBanner(opts: {
  sourceTrackerId: UploadTrackerId
  sourceSiteUrl: string
  sourceTorrentId: number
  /** Source group id, for a precise torrent deep link; falls back to torrentid. */
  sourceGroupId?: number
  sourceUserId: number
  uploaderLabel: string
}): string {
  const src = trackerCode(opts.sourceTrackerId)
  const site = opts.sourceSiteUrl.replace(/\/+$/, '')
  const torrentUrl =
    opts.sourceGroupId && opts.sourceGroupId > 0
      ? `${site}/torrents.php?id=${opts.sourceGroupId}&torrentid=${opts.sourceTorrentId}#torrent${opts.sourceTorrentId}`
      : `${site}/torrents.php?torrentid=${opts.sourceTorrentId}`
  const uploaderUrl = `${site}/user.php?id=${opts.sourceUserId}`
  const uploader = opts.uploaderLabel
  const possessive = uploader === 'my' ? '' : "'s"

  const creditLine =
    `[img]${CROSSPOST_ICON_URL}[/img] ` +
    `[color=blue][b]Cross-post of [/b][/color]` +
    `[url=${uploaderUrl}][color=red][b]${uploader}[/b][/color][/url]` +
    `[color=blue][b]${possessive} ${src} [/b][/color]` +
    `[url=${torrentUrl}][color=red][b]upload[/b][/color][/url]`
  return `${creditLine}\n[hr] ${avarohaCreditLine()}`
}

/** Prepend the credit banner to the (possibly edited) source description. */
export function buildCrosspostReleaseDesc(banner: string, description: string): string {
  return description.trim() === '' ? banner : `${banner}\n${description}`
}

/**
 * The multipart fields for the target `action=upload`, sourced from the fetched
 * release. `composeUploadFormData` turns `true` into `"on"` and drops `false`,
 * so booleans pass through as-is. The tracker client adds `auth` and the files.
 */
export function buildCrosspostUploadData(
  preview: CrosspostPreview,
  overrides: { releaseTypeId: number; releaseDescription: string; coverUrl: string }
): TrackerUploadData {
  return {
    submit: true,
    type: 0,
    title: preview.title,
    'artists[]': preview.artists.map((a) => a.name),
    'importance[]': preview.artists.map((a) => a.importance),
    year: preview.year,
    releasetype: overrides.releaseTypeId,
    format: preview.format,
    bitrate: preview.bitrate,
    media: preview.media,
    tags: preview.tags.join(','),
    image: overrides.coverUrl,
    album_desc: preview.albumDescription,
    release_desc: overrides.releaseDescription,
    remaster: true,
    remaster_year: preview.remasterYear,
    remaster_title: preview.remasterTitle,
    remaster_record_label: preview.remasterRecordLabel,
    remaster_catalogue_number: preview.remasterCatalogueNumber,
    scene: preview.scene
  }
}
