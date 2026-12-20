import type { UploadTrackerId } from '../trackers'
import type { TrackerGroupSuggestion } from './upload'

export interface CrosspostArtist {
  name: string
  /** Gazelle importance: 1 main, 2 guest, 3 remixer, 4 composer, 5 conductor, 6 DJ, 7 producer. */
  importance: number
}

/** A release on one tracker, mapped for reposting to another. */
export interface CrosspostPreview {
  sourceTrackerId: UploadTrackerId
  targetTrackerId: UploadTrackerId
  sourceTorrentId: number
  sourceGroupId: number
  sourceTorrentUrl: string

  title: string
  artists: CrosspostArtist[]
  year: number
  /** In the target tracker's numbering. */
  releaseTypeId: number
  releaseTypeName: string
  format: string
  media: string
  bitrate: string
  tags: string
  coverUrl: string
  albumDescription: string
  /** The source torrent's own description, editable before submit. */
  releaseDescription: string
  remasterYear: number
  remasterTitle: string
  remasterRecordLabel: string
  remasterCatalogueNumber: string
  scene: boolean
  hasLog: boolean
  releaseFolderName: string
  sourceUploader: string

  /** Groups on the target that may already hold this release. */
  targetGroups: TrackerGroupSuggestion[]
  /** A target group with the same title and year, preselected. */
  suggestedGroupId: number | null
  /** Where qBittorrent keeps the source torrent's files, for seeding. */
  seedSavePath: string | null
  /** The release folder on this computer, for logs. */
  localFolder: string | null
}

export interface CrosspostSubmitRequest {
  sourceTrackerId: UploadTrackerId
  targetTrackerId: UploadTrackerId
  sourceTorrentId: number
  releaseTypeId: number
  releaseDescription: string
  /** Existing target group to add the torrent to; null creates a group. */
  groupId: number | null
  /** Host the cover on the target's cover image host instead of linking the source's. */
  rehostCover: boolean
  /** Add the new torrent to qBittorrent next to the source torrent's files. */
  addToClient: boolean
}

export type CrosspostResult =
  | {
      ok: true
      torrentId: number
      torrentUrl: string
      groupUrl: string
      savedTorrentPath: string | null
      seeded: boolean
      /** Problems after the upload succeeded. Never a reason to upload again. */
      warnings: string[]
    }
  | { ok: false; error: string }
