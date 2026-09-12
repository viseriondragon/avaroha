import { readdir, readFile, writeFile, mkdir, stat } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { tmpdir } from 'node:os'
import bencode from 'bencode'
import type { Config } from '@shared/types/config'
import { trackerCode, trackerName, type UploadTrackerId } from '@shared/trackers'
import type {
  CrosspostPreview,
  CrosspostResult,
  CrosspostSubmitRequest
} from '@shared/types/crosspost'
import { createTrackers, type Tracker } from '@main/core/tools/trackers'
import { GAZELLE_USER_AGENT, type GazelleClient } from '@main/core/tools/trackers/gazelle'
import type { GazelleIndexResponse } from '@main/core/tools/trackers/types'
import {
  createTorrent,
  writeTorrentFile,
  torrentFilePath,
  infoHash,
  type TorrentMeta
} from '@main/core/tools/torrent/createTorrent'
import { createQBittorrentClient } from '@main/core/tools/torrentClient/qbittorrent'
import { trackerHTTPSURL } from '@shared/config/network'
import { imgbbProvider } from '@main/core/tools/imagehosts/imgbb'
import {
  buildCrosspostBanner,
  buildCrosspostReleaseDesc,
  buildCrosspostUploadData,
  mapSourceToPreview,
  parseSourceTorrentId
} from '@main/core/crosspost/map'
import { locateReleaseFolder } from '@main/core/crosspost/locate'
import { enumerateReleaseFiles } from '@main/core/tools/releaseFiles'

export interface CrosspostServiceDeps {
  getConfig: () => Config
}

interface BuiltTorrent {
  data: Uint8Array
  /** Present only when built from local files (used to save a .torrent file). */
  meta: TorrentMeta | null
}

export class CrosspostService {
  constructor(private readonly deps: CrosspostServiceDeps) {}

  private trackerOrThrow(trackers: Tracker[], id: UploadTrackerId): Tracker {
    const tracker = trackers.find((t) => t.id === id)
    if (!tracker) throw new Error(`Tracker ${trackerName(id)} is not configured`)
    return tracker
  }

  /**
   * Where the release data lives: what the torrent client stores, not the
   * `source` staging folder (that is for new rips). Preference order is the
   * qBittorrent save path and its category-nested variant, then the seeding
   * folder; the live qBittorrent lookup in `findReleaseData` takes priority.
   */
  private candidateDirs(cfg: Config): Array<string | undefined> {
    const category = cfg.torrentClient.category.trim()
    const savePath = cfg.torrentClient.savePath.trim()
    const seeding = cfg.directories.seeding.trim()
    const dirs = [savePath, seeding]
    if (category) {
      if (savePath) dirs.push(join(savePath, category))
      if (seeding) dirs.push(join(seeding, category))
    }
    return dirs
  }

  /**
   * Resolve the release's on-disk folder. First ask qBittorrent where it holds a
   * torrent of this name (authoritative `contentPath`, honouring the configured
   * save path + category); fall back to probing the candidate directories.
   */
  private async findReleaseData(cfg: Config, folderName: string): Promise<string | null> {
    if (!folderName.trim()) return null

    if (cfg.torrentClient.enabled) {
      try {
        const client = createQBittorrentClient(cfg.torrentClient)
        const category = cfg.torrentClient.category.trim()
        const pools = category ? [{ category }, {}] : [{}]
        for (const params of pools) {
          const torrents = await client.getTorrents(params)
          const match = torrents.find(
            (t) => t.name === folderName || basename(t.contentPath) === folderName
          )
          if (match?.contentPath && (await isDirectory(match.contentPath))) {
            return match.contentPath
          }
        }
      } catch {
        // qBittorrent unreachable or auth failed — fall back to the filesystem.
      }
    }

    return locateReleaseFolder(folderName, this.candidateDirs(cfg))
  }

  async fetchSource(
    sourceTrackerId: UploadTrackerId,
    targetTrackerId: UploadTrackerId,
    input: string
  ): Promise<CrosspostPreview> {
    if (sourceTrackerId === targetTrackerId) {
      throw new Error('Source and target trackers must be different')
    }
    const torrentId = parseSourceTorrentId(input)
    if (torrentId === null) {
      throw new Error('Enter a source torrent link or numeric id')
    }

    const cfg = this.deps.getConfig()
    const trackers = createTrackers(cfg)
    const source = this.trackerOrThrow(trackers, sourceTrackerId)
    // Ensure the target is configured too, so the review screen never offers a
    // target that would fail at submit.
    this.trackerOrThrow(trackers, targetTrackerId)

    const rawSource = await source.client.torrent(torrentId)
    const preview = mapSourceToPreview(
      rawSource,
      sourceTrackerId,
      targetTrackerId,
      source.client.siteUrl
    )

    preview.locatedFolder = await this.findReleaseData(cfg, preview.releaseFolderName)
    return preview
  }

  async submit(request: CrosspostSubmitRequest): Promise<CrosspostResult> {
    try {
      return await this.runSubmit(request)
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  }

  private async runSubmit(request: CrosspostSubmitRequest): Promise<CrosspostResult> {
    const { sourceTrackerId, targetTrackerId, sourceTorrentId } = request
    const cfg = this.deps.getConfig()
    const trackers = createTrackers(cfg)
    const source = this.trackerOrThrow(trackers, sourceTrackerId)
    const target = this.trackerOrThrow(trackers, targetTrackerId)
    const warnings: string[] = []

    // Re-fetch the source so the torrent contents, logs, and uploader identity
    // are authoritative rather than trusted from the renderer.
    const rawSource = await source.client.torrent(sourceTorrentId)
    const preview = mapSourceToPreview(
      rawSource,
      sourceTrackerId,
      targetTrackerId,
      source.client.siteUrl
    )
    const sourceIndex = await source.client.authenticate()
    const targetIndex = await target.client.authenticate()

    const locatedFolder = await this.findReleaseData(cfg, preview.releaseFolderName)

    // A folder matched by name is not proof of matching content: it could be an
    // incomplete download, retagged files, or a different edition sharing the
    // name. Verify the local files against the source torrent's file list before
    // building and publishing them. Modelled on caesura's ContentVerifier.
    if (locatedFolder) {
      await this.verifyLocalContent(rawSource, locatedFolder, warnings)
    }

    const built = locatedFolder
      ? await this.buildFromLocalFiles(locatedFolder, target.client, targetTrackerId)
      : await this.rewriteSourceTorrent(
          source.client,
          sourceIndex,
          sourceTorrentId,
          targetTrackerId,
          targetIndex.passkey
        )
    if (!locatedFolder) {
      warnings.push(
        `Release files were not found locally, so a rewritten source .torrent was uploaded. ` +
          `You must have the data to seed on ${trackerName(targetTrackerId)}.`
      )
    }

    const coverUrl = await this.resolveCover(cfg, preview.coverUrl, request.rehostCover, warnings)

    const banner = buildCrosspostBanner({
      sourceTrackerId,
      sourceSiteUrl: source.client.siteUrl,
      sourceTorrentId,
      sourceGroupId: preview.sourceGroupId,
      sourceUserId: this.sourceUserId(rawSource),
      uploaderLabel: this.uploaderLabel(rawSource, sourceIndex.id)
    })
    const releaseDesc = buildCrosspostReleaseDesc(banner, request.releaseDescription)

    const uploadData = buildCrosspostUploadData(preview, {
      releaseTypeId: request.releaseTypeId,
      releaseDescription: releaseDesc,
      coverUrl
    })

    const logFiles = await this.collectLogFiles(
      preview.hasLog,
      locatedFolder,
      targetTrackerId,
      warnings
    )

    const uploaded = await target.client.upload(uploadData, {
      torrentData: built.data,
      logFiles
    })
    const torrentUrl = `${target.client.siteUrl}/torrents.php?torrentid=${uploaded.torrentId}`

    // The upload is now confirmed on the tracker. Anything after this point —
    // saving the .torrent, seeding — is post-processing: a failure here must be
    // reported as a warning, never as an upload failure. Surfacing { ok: false }
    // would hide the accepted upload and invite a duplicate re-upload on retry.
    let savedTorrentPath: string | null = null
    try {
      savedTorrentPath = await this.saveTorrentFile(
        cfg,
        built,
        preview.releaseFolderName,
        targetTrackerId
      )
    } catch (err) {
      warnings.push(
        `Uploaded to ${trackerName(targetTrackerId)}, but saving the local .torrent file failed ` +
          `(${err instanceof Error ? err.message : String(err)}). ` +
          `Download it from the tracker instead — do not re-upload.`
      )
    }

    let seeded = false
    if (request.addToClient) {
      seeded = await this.seed(cfg, built.data, locatedFolder, warnings)
    }

    return { ok: true, torrentUrl, torrentId: uploaded.torrentId, savedTorrentPath, seeded, warnings }
  }

  private async buildFromLocalFiles(
    folder: string,
    targetClient: GazelleClient,
    targetTrackerId: UploadTrackerId
  ): Promise<BuiltTorrent> {
    const created = await createTorrent({
      folderPath: folder,
      announceUrl: targetClient.announce,
      source: trackerCode(targetTrackerId),
      createdBy: GAZELLE_USER_AGENT,
      skipPayloadCheck: true
    })
    return { data: created.data, meta: created.meta }
  }

  /**
   * Verify that the located folder actually holds the source torrent's release.
   *
   * We rebuild the torrent from local files, so the infohash necessarily differs
   * and cannot be compared. Instead — like caesura's ContentVerifier — we compare
   * the source torrent's declared files (name + size) against what is on disk.
   * File sizes are the load-bearing check: an incomplete download, retagged
   * files, or a different edition all change at least one size. A mismatch aborts
   * before anything is uploaded, so the wrong bytes are never published.
   */
  private async verifyLocalContent(
    rawSource: unknown,
    folder: string,
    warnings: string[]
  ): Promise<void> {
    const expected = parseGazelleFileList(sourceFileListString(rawSource))
    if (expected.length === 0) {
      warnings.push(
        'The source torrent did not report a file list, so the local files could not be ' +
          'verified against it — make sure the folder holds the correct, complete release.'
      )
      return
    }

    const local = await enumerateReleaseFiles(folder)

    // Match by size (exact, and immune to filename encoding / path-separator
    // differences between trackers). Consume matches so counts must line up too.
    const pool = new Map<number, number>()
    for (const file of local) pool.set(file.size, (pool.get(file.size) ?? 0) + 1)

    const missing: SourceFile[] = []
    for (const file of expected) {
      const available = pool.get(file.size) ?? 0
      if (available <= 0) {
        missing.push(file)
        continue
      }
      pool.set(file.size, available - 1)
    }

    if (missing.length > 0) {
      const example = missing[0]!
      throw new Error(
        `The local folder "${basename(folder)}" does not match the source torrent: ` +
          `${missing.length} of ${expected.length} file(s) are missing or a different size ` +
          `(e.g. "${example.name}", ${example.size} bytes). ` +
          `Crosspost stopped so the wrong data is not published — check the folder, ` +
          `then retry.`
      )
    }

    // Sizes all matched, but if the filenames don't line up the folder may still
    // be a different pressing that happens to share sizes. Surface it, don't block.
    const localNames = new Set(local.map((file) => baseName(file.relativePath).toLowerCase()))
    const renamed = expected.filter((file) => !localNames.has(baseName(file.name).toLowerCase()))
    if (renamed.length > 0) {
      warnings.push(
        `${renamed.length} local file name(s) differ from the source torrent ` +
          `(e.g. "${renamed[0]!.name}") though their sizes match — double-check this is the ` +
          `same release before seeding.`
      )
    }
  }

  /**
   * The fallback when the data is not local: download the source .torrent and
   * rewrite its announce + `info.source` for the target. Changes the infohash,
   * so the target treats it as a fresh torrent the user must already hold.
   */
  private async rewriteSourceTorrent(
    sourceClient: GazelleClient,
    sourceIndex: GazelleIndexResponse,
    torrentId: number,
    targetTrackerId: UploadTrackerId,
    targetPasskey: string
  ): Promise<BuiltTorrent> {
    const url =
      `${sourceClient.siteUrl}/torrents.php?action=download&id=${torrentId}` +
      `&authkey=${sourceIndex.authkey}&torrent_pass=${sourceIndex.passkey}`
    const res = await fetch(url, { headers: { 'User-Agent': GAZELLE_USER_AGENT } })
    if (!res.ok) {
      throw new Error(`Could not download the source .torrent (HTTP ${res.status})`)
    }
    const bytes = new Uint8Array(await res.arrayBuffer())
    const meta = bencode.decode(bytes) as unknown as TorrentMeta
    const announceUrl = trackerHTTPSURL(this.deps.getConfig().trackers[targetTrackerId].announceUrl)
    meta.info.source = new TextEncoder().encode(trackerCode(targetTrackerId))
    meta.announce = new TextEncoder().encode(`${announceUrl}/${targetPasskey}/announce`)
    // The source .torrent may carry a BEP 12 `announce-list` holding the source
    // tracker's announce URL (with its passkey). Clients that honour it take it
    // over `announce`, so it must not survive: drop it entirely and let the
    // rewritten single `announce` (the target) be authoritative. Leaving it would
    // leak the source passkey and announce the release to the wrong tracker.
    delete (meta as Record<string, unknown>)['announce-list']
    delete (meta as Record<string, unknown>).comment
    return { data: bencode.encode(meta) as unknown as Uint8Array, meta: null }
  }

  private async resolveCover(
    cfg: Config,
    sourceCoverUrl: string,
    rehost: boolean,
    warnings: string[]
  ): Promise<string> {
    if (!rehost || !sourceCoverUrl) return sourceCoverUrl
    try {
      const res = await fetch(sourceCoverUrl, { headers: { 'User-Agent': GAZELLE_USER_AGENT } })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const bytes = new Uint8Array(await res.arrayBuffer())
      const dir = join(tmpdir(), 'avaroha-crosspost')
      await mkdir(dir, { recursive: true })
      const ext = coverExtension(sourceCoverUrl)
      const tmpPath = join(dir, `cover-${Date.now()}${ext}`)
      await writeFile(tmpPath, bytes)
      const hosted = await imgbbProvider.upload(cfg, tmpPath)
      if (!hosted) throw new Error('image host returned no URL')
      return hosted
    } catch (err) {
      warnings.push(
        `Could not re-host the cover (${err instanceof Error ? err.message : String(err)}); ` +
          `linked the source image instead.`
      )
      return sourceCoverUrl
    }
  }

  private async collectLogFiles(
    hasLog: boolean,
    folder: string | null,
    targetTrackerId: UploadTrackerId,
    warnings: string[]
  ): Promise<Array<{ filename: string; data: Uint8Array }> | undefined> {
    if (!hasLog) return undefined
    if (!folder) {
      // OPS rejects a logged upload that arrives with no log file; RedCurry
      // sends an empty placeholder to get past it. Otherwise just remind.
      if (trackerCode(targetTrackerId) === 'OPS') {
        return [{ filename: 'log.log', data: new Uint8Array(0) }]
      }
      warnings.push('This release has logs, but the files were not found locally — upload them manually.')
      return undefined
    }
    const entries = await readdir(folder, { withFileTypes: true, recursive: true }).catch(() => [])
    const logs: Array<{ filename: string; data: Uint8Array }> = []
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.log')) continue
      const full = join(entry.parentPath ?? folder, entry.name)
      logs.push({ filename: entry.name, data: new Uint8Array(await readFile(full)) })
    }
    return logs.length > 0 ? logs : undefined
  }

  private async saveTorrentFile(
    cfg: Config,
    built: BuiltTorrent,
    folderName: string,
    targetTrackerId: UploadTrackerId
  ): Promise<string | null> {
    const dir = cfg.directories.torrents.trim()
    if (!dir) return null
    const path = torrentFilePath(dir, folderName, trackerCode(targetTrackerId))
    if (built.meta) {
      await writeTorrentFile(built.meta, path)
    } else {
      await mkdir(dir, { recursive: true, mode: 0o755 })
      await writeFile(path, built.data)
    }
    return path
  }

  private async seed(
    cfg: Config,
    torrentData: Uint8Array,
    locatedFolder: string | null,
    warnings: string[]
  ): Promise<boolean> {
    if (!cfg.torrentClient.enabled) {
      warnings.push('qBittorrent is not enabled, so the torrent was not added for seeding.')
      return false
    }
    if (!locatedFolder) {
      warnings.push('Files were not found locally, so the torrent was not added to qBittorrent.')
      return false
    }
    try {
      const client = createQBittorrentClient(cfg.torrentClient)
      const savePath = dirnameOf(locatedFolder)
      await client.addTorrent(torrentData, {
        savePath,
        category: cfg.torrentClient.category || undefined,
        paused: false,
        filename: `${basename(locatedFolder)}.torrent`
      })
      const present = await client.getTorrent(infoHashOf(torrentData))
      if (!present) {
        warnings.push('qBittorrent accepted the request but is not holding the torrent yet.')
        return false
      }
      return true
    } catch (err) {
      warnings.push(`Could not add to qBittorrent: ${err instanceof Error ? err.message : String(err)}`)
      return false
    }
  }

  private sourceUserId(rawSource: unknown): number {
    const torrent = (rawSource as { torrent?: { userId?: unknown } }).torrent
    const id = Number(torrent?.userId)
    return Number.isFinite(id) ? id : 0
  }

  private uploaderLabel(rawSource: unknown, ownUserId: number | undefined): string {
    const torrent = (rawSource as { torrent?: { userId?: unknown; username?: unknown } }).torrent
    const uploaderId = Number(torrent?.userId)
    if (ownUserId !== undefined && Number.isFinite(uploaderId) && uploaderId === ownUserId) {
      return 'my'
    }
    return String(torrent?.username ?? 'a user')
  }
}

interface SourceFile {
  name: string
  size: number
}

/** Pull the Gazelle `fileList` string off a raw torrent response. */
function sourceFileListString(rawSource: unknown): string {
  const torrent = (rawSource as { torrent?: { fileList?: unknown } }).torrent
  const value = torrent?.fileList
  return typeof value === 'string' ? value : ''
}

/**
 * Parse Gazelle's `fileList`: entries "name{{{size}}}" joined by "|||".
 * Malformed or zero-size entries are dropped rather than trusted.
 */
function parseGazelleFileList(fileList: string): SourceFile[] {
  if (!fileList.trim()) return []
  const files: SourceFile[] = []
  for (const entry of fileList.split('|||')) {
    const match = /^(.*)\{\{\{(\d+)\}\}\}$/.exec(entry.trim())
    if (!match) continue
    const size = Number(match[2])
    if (!Number.isFinite(size) || size <= 0) continue
    files.push({ name: decodeHtmlEntities(match[1]!.trim()), size })
  }
  return files
}

/** Final path segment, tolerating both "/" and "\" separators. */
function baseName(path: string): string {
  return path.split(/[\\/]/).pop() ?? path
}

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;|&apos;/g, "'")
}

async function isDirectory(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory()
  } catch {
    return false
  }
}

function coverExtension(url: string): string {
  const match = /\.(jpe?g|png|gif|webp)(?:[?#]|$)/i.exec(url)
  return match?.[1] ? `.${match[1].toLowerCase()}` : '.jpg'
}

function dirnameOf(path: string): string {
  const normalized = path.replace(/[\\/]+$/, '')
  const idx = Math.max(normalized.lastIndexOf('/'), normalized.lastIndexOf('\\'))
  return idx <= 0 ? normalized : normalized.slice(0, idx)
}

function infoHashOf(torrentData: Uint8Array): string {
  const meta = bencode.decode(torrentData) as unknown as TorrentMeta
  return infoHash(meta)
}
