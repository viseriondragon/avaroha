import bencode from 'bencode'
import { trackerCode, type UploadTrackerId } from '@shared/trackers'
import { normalizeTrackerHost } from '@shared/config/network'
import {
  crosswalkReleaseType,
  normalizeMediaForTarget,
  releaseTypeName
} from '@shared/upload/crosspostReleaseTypes'
import { avarohaCreditLine } from '@shared/upload/branding'
import { formatTrackerTags } from '@shared/upload/trackerTags'
import type { CrosspostArtist, CrosspostPreview } from '@shared/types/crosspost'
import type { TorrentMeta } from '@main/core/tools/torrent/createTorrent'
import type { TrackerUploadData } from '@main/core/tools/trackers/types'
import { asArray, asRecord, decodeHtml } from '@main/core/tools/trackers/json'

/** musicInfo role → Gazelle importance, as in RedCurry. */
const ROLE_IMPORTANCE: Array<[string, number]> = [
  ['artists', 1],
  ['with', 2],
  ['remixedBy', 3],
  ['composers', 4],
  ['conductor', 5],
  ['dj', 6],
  ['producer', 7]
]

const CROSSPOST_ICON_URL = 'https://i.ibb.co/bMF1b2fx/cross-post.png'

export type SourcePreview = Omit<CrosspostPreview, 'targetGroups' | 'suggestedGroupId' | 'seedSavePath' | 'localFolder'>

/** A torrent permalink, a `torrentid=N` URL or a bare id. */
export function parseSourceTorrentId(input: string): number | null {
  const trimmed = input.trim()
  const fromUrl = /[?&]torrentid=(\d+)/.exec(trimmed)
  if (fromUrl) return Number(fromUrl[1])
  return /^\d+$/.test(trimmed) ? Number(trimmed) : null
}

/** A pasted link must come from the chosen source tracker; a bare id always fits. */
export function sourceLinkMatchesTracker(input: string, siteHost: string): boolean {
  const trimmed = input.trim()
  if (/^\d+$/.test(trimmed)) return true
  try {
    return normalizeTrackerHost(new URL(trimmed).host) === normalizeTrackerHost(siteHost)
  } catch {
    return false
  }
}

function toNumber(value: unknown): number {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

function toText(value: unknown): string {
  return typeof value === 'string' ? decodeHtml(value) : ''
}

export function extractArtists(musicInfo: unknown): CrosspostArtist[] {
  const info = asRecord(musicInfo)
  return ROLE_IMPORTANCE.flatMap(([role, importance]) =>
    asArray(info[role])
      .map((entry) => toText(asRecord(entry).name))
      .filter(Boolean)
      .map((name) => ({ name, importance }))
  )
}

/** A Gazelle `action=torrent` response, mapped for the target tracker. */
export function mapSourceToPreview(
  rawSource: unknown,
  sourceTrackerId: UploadTrackerId,
  targetTrackerId: UploadTrackerId,
  sourceTorrentUrl: string
): SourcePreview {
  const response = asRecord(rawSource)
  const group = asRecord(response.group)
  const torrent = asRecord(response.torrent)
  const releaseTypeId = crosswalkReleaseType(toNumber(group.releaseType), sourceTrackerId, targetTrackerId)

  return {
    sourceTrackerId,
    targetTrackerId,
    sourceTorrentId: toNumber(torrent.id),
    sourceGroupId: toNumber(group.id),
    sourceTorrentUrl,
    title: toText(group.name),
    artists: extractArtists(group.musicInfo),
    year: toNumber(group.year),
    releaseTypeId,
    releaseTypeName: releaseTypeName(targetTrackerId, releaseTypeId),
    format: String(torrent.format ?? ''),
    media: normalizeMediaForTarget(String(torrent.media ?? ''), targetTrackerId),
    bitrate: String(torrent.encoding ?? ''),
    tags: formatTrackerTags(asArray(group.tags).map((tag) => String(tag))),
    coverUrl: String(group.wikiImage ?? ''),
    albumDescription: toText(group.bbBody) || toText(group.wikiBBcode),
    releaseDescription: toText(torrent.description),
    remasterYear: toNumber(torrent.remasterYear) || toNumber(group.year),
    remasterTitle: toText(torrent.remasterTitle),
    remasterRecordLabel: toText(torrent.remasterRecordLabel) || toText(group.recordLabel),
    remasterCatalogueNumber: toText(torrent.remasterCatalogueNumber) || toText(group.catalogueNumber),
    scene: torrent.scene === true,
    hasLog: torrent.hasLog === true,
    releaseFolderName: toText(torrent.filePath).replace(/\u200e+/g, ''),
    sourceUploader: String(torrent.username ?? '')
  }
}

/** Log files the source torrent holds, relative to its folder. */
export function sourceLogPaths(rawSource: unknown): string[] {
  const fileList = asRecord(asRecord(rawSource).torrent).fileList
  if (typeof fileList !== 'string') return []
  return fileList
    .split('|||')
    .map((entry) => /^(.*)\{\{\{\d+\}\}\}$/.exec(entry.trim())?.[1]?.trim() ?? '')
    .map((name) => decodeHtml(name))
    .filter((name) => name.toLowerCase().endsWith('.log'))
}

/**
 * The credit above the reposted description: "Cross-post of {uploader}'s
 * {SRC} upload", linking both, then the Avaroha credit line.
 */
export function buildCrosspostBanner(opts: {
  sourceTrackerId: UploadTrackerId
  sourceSiteUrl: string
  sourceTorrentId: number
  /** For a link straight to the torrent in its group. */
  sourceGroupId?: number
  sourceUserId: number
  uploaderLabel: string
}): string {
  const site = opts.sourceSiteUrl.replace(/\/+$/, '')
  const id = opts.sourceTorrentId
  const torrentUrl = opts.sourceGroupId
    ? `${site}/torrents.php?id=${opts.sourceGroupId}&torrentid=${id}#torrent${id}`
    : `${site}/torrents.php?torrentid=${id}`
  const possessive = opts.uploaderLabel === 'my' ? '' : "'s"
  const creditLine =
    `[img]${CROSSPOST_ICON_URL}[/img] ` +
    `[color=blue][b]Cross-post of [/b][/color]` +
    `[url=${site}/user.php?id=${opts.sourceUserId}][color=red][b]${opts.uploaderLabel}[/b][/color][/url]` +
    `[color=blue][b]${possessive} ${trackerCode(opts.sourceTrackerId)} [/b][/color]` +
    `[url=${torrentUrl}][color=red][b]upload[/b][/color][/url]`
  return `${creditLine}\n[hr] ${avarohaCreditLine()}`
}

export function buildCrosspostReleaseDesc(banner: string, description: string): string {
  return description.trim() === '' ? banner : `${banner}\n${description}`
}

/** "my" when the source upload is the user's own, otherwise the uploader's name. */
export function uploaderLabel(rawSource: unknown, ownUserId: number | undefined): string {
  const torrent = asRecord(asRecord(rawSource).torrent)
  const uploaderId = Number(torrent.userId)
  if (ownUserId !== undefined && Number.isFinite(uploaderId) && uploaderId === ownUserId) return 'my'
  return String(torrent.username ?? 'a user')
}

export function sourceUserId(rawSource: unknown): number {
  return toNumber(asRecord(asRecord(rawSource).torrent).userId)
}

/** The fields for the target's `action=upload`; the client adds `auth` and the files. */
export function buildCrosspostUploadData(
  preview: SourcePreview,
  overrides: { releaseTypeId: number; releaseDescription: string; coverUrl: string; groupId: number | null }
): TrackerUploadData {
  return {
    submit: true,
    type: 0,
    ...(overrides.groupId ? { groupid: overrides.groupId } : {}),
    title: preview.title,
    'artists[]': preview.artists.map((artist) => artist.name),
    'importance[]': preview.artists.map((artist) => artist.importance),
    year: preview.year,
    releasetype: overrides.releaseTypeId,
    format: preview.format,
    bitrate: preview.bitrate,
    media: preview.media,
    tags: preview.tags,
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

/**
 * The source .torrent, pointed at the target: its announce URL and source
 * flag change (and with them the info hash); the files stay the same. The
 * source's announce list and comment carry the source passkey, so they go.
 */
export function rewriteTorrentForTarget(
  data: Uint8Array,
  announceUrl: string,
  targetCode: string
): Uint8Array<ArrayBuffer> {
  const meta = bencode.decode(data) as unknown as TorrentMeta
  if (!meta?.info || typeof meta.info !== 'object') throw new Error('The source .torrent has no info dictionary')
  const encoder = new TextEncoder()
  meta.info.source = encoder.encode(targetCode)
  meta.announce = encoder.encode(announceUrl)
  const record = meta as Record<string, unknown>
  delete record['announce-list']
  delete record.comment
  return Uint8Array.from(bencode.encode(meta))
}
