import type { UploadTrackerId } from '../trackers'

export interface CrosspostArtist {
  name: string
  /** Gazelle importance id: 1=main, 2=guest, 3=remixer, 4=composer, 5=conductor, 6=dj, 7=producer. */
  importance: number
}

/**
 * A source release fetched from one tracker and mapped for reposting to another.
 * Everything the review screen shows, and everything `submit` needs, lives here.
 */
export interface CrosspostPreview {
  sourceTrackerId: UploadTrackerId
  targetTrackerId: UploadTrackerId
  sourceTorrentId: number
  sourceGroupId: number
  sourceTorrentUrl: string

  title: string
  artists: CrosspostArtist[]
  year: number

  /** Release-type id already translated into the target tracker's id space. */
  releaseTypeId: number
  releaseTypeName: string

  format: string
  media: string
  bitrate: string
  tags: string[]

  coverUrl: string
  albumDescription: string
  /** The source torrent's per-release description; the editable part on submit. */
  releaseDescription: string

  remasterYear: number
  remasterTitle: string
  remasterRecordLabel: string
  remasterCatalogueNumber: string
  scene: boolean
  hasLog: boolean

  /** The release folder name (`torrent.filePath`), used to locate local files. */
  releaseFolderName: string
  sourceUploader: string

  /** True when the source description already references the target tracker. */
  alreadyOnTarget: boolean
  /** Where the release data was found locally, if anywhere. */
  locatedFolder: string | null
}

export interface CrosspostSubmitRequest {
  sourceTrackerId: UploadTrackerId
  targetTrackerId: UploadTrackerId
  sourceTorrentId: number
  /** Final release-type id (target space), possibly edited from the preview. */
  releaseTypeId: number
  /** Final per-release description (the source description, possibly edited). */
  releaseDescription: string
  /** Re-host the cover on ImgBB instead of linking the source's image. */
  rehostCover: boolean
  /** Add the new torrent to qBittorrent for seeding. */
  addToClient: boolean
}

export type CrosspostResult =
  | {
      ok: true
      torrentUrl: string
      torrentId: number
      savedTorrentPath: string | null
      seeded: boolean
      /** Non-fatal notes (e.g. files not found, cover re-host failed, log reminder). */
      warnings: string[]
    }
  | { ok: false; error: string }
