import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, extname, join } from 'node:path'
import bencode from 'bencode'
import type { Config } from '@shared/types/config'
import type { HealthRow } from '@shared/types'
import { isCoverImageHostId, isValidCoverImageHost } from '@shared/config/imageHosts'
import { trackerCode, trackerName, type UploadTrackerId } from '@shared/trackers'
import type { CrosspostPreview, CrosspostResult, CrosspostSubmitRequest } from '@shared/types/crosspost'
import {
  buildAccentFallbackQueries,
  buildDupeSearchStrings,
  normalizeTitleForMatch
} from '@shared/upload/dupeSearch'
import { validateTrackerHealth } from '@shared/upload/validation'
import {
  buildCrosspostBanner,
  buildCrosspostReleaseDesc,
  buildCrosspostUploadData,
  mapSourceToPreview,
  parseSourceTorrentId,
  rewriteTorrentForTarget,
  sourceLinkMatchesTracker,
  sourceLogPaths,
  sourceUserId,
  uploaderLabel,
  type SourcePreview
} from '@main/core/crosspost/map'
import { locateReleaseFolder } from '@main/core/crosspost/locate'
import { createEnabledTrackers, type Tracker } from '@main/core/tools/trackers'
import { healthcheckTrackers } from '@main/core/tools/trackers/health'
import { infoHash, torrentFileName, type TorrentMeta } from '@main/core/tools/torrent/createTorrent'
import { createQBittorrentClient } from '@main/core/tools/torrentClient'
import { uploadImageToHost } from '@main/core/tools/imagehosts/upload'
import { searchTrackerGroups } from '@main/core/uploadflow/groupSearch'
import { trackerHealthStore } from './trackerHealthStore'
import { waitForTorrent } from './seedService'

const PRE_SUBMIT_HEALTH_FRESH_MS = 5 * 60 * 1000
const SOURCE_CACHE_MS = 10 * 60 * 1000

export interface CrosspostServiceDeps {
  getConfig: () => Config
  openExternal?: (url: string) => Promise<void>
}

interface CachedSource {
  raw: unknown
  torrentData: Uint8Array
  fetchedAt: number
}

export class CrosspostService {
  private readonly sources = new Map<string, CachedSource>()

  constructor(private readonly deps: CrosspostServiceDeps) {}

  async preview(
    sourceTrackerId: UploadTrackerId,
    targetTrackerId: UploadTrackerId,
    input: string
  ): Promise<CrosspostPreview> {
    if (sourceTrackerId === targetTrackerId) throw new Error('Pick two different trackers.')
    const torrentId = parseSourceTorrentId(input)
    if (torrentId === null) throw new Error('Enter a source torrent link or ID.')

    const cfg = this.deps.getConfig()
    const { source, target } = this.trackers(cfg, sourceTrackerId, targetTrackerId)
    if (!sourceLinkMatchesTracker(input, cfg.trackers[sourceTrackerId].siteUrl)) {
      throw new Error(`That link is not from ${trackerName(sourceTrackerId)}.`)
    }

    const { raw, torrentData } = await this.fetchSource(source, torrentId, true)
    const mapped = mapSourceToPreview(raw, sourceTrackerId, targetTrackerId, source.client.torrentUrl(torrentId))
    const placement = await this.findSourceData(cfg, torrentData, mapped.releaseFolderName)
    const targetGroups = await this.searchTargetGroups(cfg, target.id, mapped)
    const title = normalizeTitleForMatch(mapped.title)
    const suggested = targetGroups.find(
      (group) => normalizeTitleForMatch(group.groupName) === title && group.year === mapped.year
    )
    return { ...mapped, targetGroups, suggestedGroupId: suggested?.groupId ?? null, ...placement }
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
    if (sourceTrackerId === targetTrackerId) throw new Error('Pick two different trackers.')
    const cfg = this.deps.getConfig()
    await this.ensureFreshHealth(cfg, [sourceTrackerId, targetTrackerId])
    const { source, target } = this.trackers(cfg, sourceTrackerId, targetTrackerId)
    const warnings: string[] = []

    const { raw, torrentData: sourceTorrent } = await this.fetchSource(source, sourceTorrentId, false)
    const preview = mapSourceToPreview(raw, sourceTrackerId, targetTrackerId, source.client.torrentUrl(sourceTorrentId))
    const placement = await this.findSourceData(cfg, sourceTorrent, preview.releaseFolderName)

    await target.client.ensureAuthenticated()
    const torrentData = rewriteTorrentForTarget(sourceTorrent, target.client.announce, trackerCode(targetTrackerId))
    const coverUrl = request.rehostCover
      ? await this.rehostCover(cfg, targetTrackerId, preview.coverUrl, warnings)
      : preview.coverUrl

    const sourceAccount = await source.client.authenticate()
    const banner = buildCrosspostBanner({
      sourceTrackerId,
      sourceSiteUrl: source.client.siteUrl,
      sourceTorrentId,
      sourceGroupId: preview.sourceGroupId,
      sourceUserId: sourceUserId(raw),
      uploaderLabel: uploaderLabel(raw, sourceAccount.id)
    })
    const uploadData = buildCrosspostUploadData(preview, {
      releaseTypeId: request.releaseTypeId,
      releaseDescription: buildCrosspostReleaseDesc(banner, request.releaseDescription),
      coverUrl,
      groupId: request.groupId
    })
    const logFiles = await this.logFiles(raw, preview, placement.localFolder, warnings)

    const uploaded = await target.upload(uploadData, { torrentData, logFiles })
    this.sources.delete(`${sourceTrackerId}:${sourceTorrentId}`)
    const torrentUrl = target.client.torrentUrl(uploaded.torrentId)
    const groupUrl = target.client.groupUrl(uploaded.groupId)

    // The upload exists from here on: later failures are warnings, never a
    // reason to upload again.
    let savedTorrentPath: string | null = null
    try {
      savedTorrentPath = await this.saveTorrent(cfg, torrentData, preview, targetTrackerId)
    } catch (err) {
      warnings.push(`Uploaded, but the .torrent was not saved (${message(err)}). Download it from the tracker; do not upload again.`)
    }
    const seeded = request.addToClient
      ? await this.seed(cfg, torrentData, placement.seedSavePath, warnings)
      : false
    if (cfg.workflow.openGroupsAfterUpload && uploaded.groupId > 0) {
      await this.deps.openExternal?.(groupUrl).catch((err: unknown) => {
        warnings.push(`Could not open ${groupUrl}: ${message(err)}`)
      })
    }

    return { ok: true, torrentId: uploaded.torrentId, torrentUrl, groupUrl, savedTorrentPath, seeded, warnings }
  }

  /** Both trackers, enabled and passing their health checks before every request. */
  private trackers(cfg: Config, sourceId: UploadTrackerId, targetId: UploadTrackerId): { source: Tracker; target: Tracker } {
    const gate = (id: UploadTrackerId): void => {
      if (!trackerHealthStore.ready(this.deps.getConfig(), id)) {
        throw new Error(`${trackerName(id)} has not passed its health checks. Check it on the Healthchecks screen.`)
      }
    }
    const trackers = createEnabledTrackers(cfg, gate)
    const find = (id: UploadTrackerId): Tracker => {
      const tracker = trackers.find((candidate) => candidate.id === id)
      if (!tracker) throw new Error(`${trackerName(id)} is not enabled in Settings.`)
      return tracker
    }
    return { source: find(sourceId), target: find(targetId) }
  }

  /** Health checks older than five minutes run again before anything is sent. */
  private async ensureFreshHealth(cfg: Config, ids: UploadTrackerId[]): Promise<void> {
    const stale = ids.filter((id) => !trackerHealthStore.freshReady(cfg, id, PRE_SUBMIT_HEALTH_FRESH_MS))
    const rows: HealthRow[] = ids
      .filter((id) => !stale.includes(id))
      .flatMap((id) => trackerHealthStore.rows(cfg, id))
    if (stale.length > 0) {
      const checked = await healthcheckTrackers(cfg, stale, 'upload')
      for (const id of stale) {
        trackerHealthStore.recordResult(cfg, id, checked.filter((row) => row.id.startsWith(`trackers:${id}:`)))
      }
      rows.push(...checked)
    }
    const error = validateTrackerHealth(rows, ids)
    if (error) throw new Error(error)
  }

  /** The source torrent's details and .torrent file, reused from the preview for a while. */
  private async fetchSource(source: Tracker, torrentId: number, refresh: boolean): Promise<Omit<CachedSource, 'fetchedAt'>> {
    const key = `${source.id}:${torrentId}`
    const cached = this.sources.get(key)
    if (!refresh && cached && Date.now() - cached.fetchedAt < SOURCE_CACHE_MS) return cached
    const raw = await source.client.torrent(torrentId)
    const torrentData = await source.client.downloadTorrent(torrentId)
    this.sources.set(key, { raw, torrentData, fetchedAt: Date.now() })
    return { raw, torrentData }
  }

  /**
   * Where the release's files are. qBittorrent knows exactly when it seeds the
   * source torrent; otherwise look for the folder name in the seeding folders.
   */
  private async findSourceData(
    cfg: Config,
    torrentData: Uint8Array,
    folderName: string
  ): Promise<Pick<CrosspostPreview, 'seedSavePath' | 'localFolder'>> {
    const candidates = [cfg.torrentClient.savePath, cfg.directories.seeding]
    if (cfg.torrentClient.enabled) {
      try {
        const client = createQBittorrentClient(cfg.torrentClient)
        const held = await client.getTorrent(infoHash(bencode.decode(torrentData) as unknown as TorrentMeta))
        if (held?.savePath) {
          const local = join(held.savePath, folderName)
          return { seedSavePath: held.savePath, localFolder: (await isDirectory(local)) ? local : null }
        }
      } catch {
        // qBittorrent is unreachable; fall back to the folders.
      }
    }
    const localFolder = await locateReleaseFolder(folderName, candidates)
    return { seedSavePath: localFolder ? dirname(localFolder) : null, localFolder }
  }

  private async searchTargetGroups(cfg: Config, targetId: UploadTrackerId, preview: SourcePreview) {
    const queryStrings = buildDupeSearchStrings({ artists: preview.artists, title: preview.title })
    try {
      const result = await searchTrackerGroups(cfg, {
        trackerIds: [targetId],
        queryStrings,
        fallbackQueryStrings: buildAccentFallbackQueries(queryStrings),
        normalizedTitle: normalizeTitleForMatch(preview.title),
        fingerprint: ''
      }, undefined, (id) => {
        if (!trackerHealthStore.ready(this.deps.getConfig(), id)) throw new Error('health checks have not passed')
      })
      return result.results
    } catch {
      return []
    }
  }

  private async rehostCover(cfg: Config, targetId: UploadTrackerId, coverUrl: string, warnings: string[]): Promise<string> {
    if (!coverUrl) return coverUrl
    const host = cfg.trackers[targetId].coverImageHost.trim()
    if (!isCoverImageHostId(host) || !isValidCoverImageHost(cfg, host, targetId)) {
      warnings.push(`${trackerName(targetId)} has no cover image host in Settings, so the source cover is linked.`)
      return coverUrl
    }
    const dir = await mkdtemp(join(tmpdir(), 'avaroha-crosspost-'))
    try {
      const response = await fetch(coverUrl)
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const path = join(dir, `cover${coverExtension(coverUrl)}`)
      await writeFile(path, new Uint8Array(await response.arrayBuffer()))
      const hosted = await uploadImageToHost(cfg, host, path)
      if (!hosted) throw new Error(`${host} returned no URL`)
      return hosted
    } catch (err) {
      warnings.push(`The cover was not re-hosted (${message(err)}), so the source cover is linked.`)
      return coverUrl
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }

  /** Only the logs the source torrent holds, read from the local folder. */
  private async logFiles(
    raw: unknown,
    preview: SourcePreview,
    localFolder: string | null,
    warnings: string[]
  ): Promise<Array<{ filename: string; data: Uint8Array<ArrayBuffer> }> | undefined> {
    if (!preview.hasLog) return undefined
    const paths = sourceLogPaths(raw)
    const logs: Array<{ filename: string; data: Uint8Array<ArrayBuffer> }> = []
    if (localFolder) {
      for (const path of paths) {
        const data = await readFile(join(localFolder, path)).catch(() => null)
        if (data) logs.push({ filename: path.split('/').at(-1) ?? path, data: new Uint8Array(data) })
      }
    }
    if (logs.length < Math.max(paths.length, 1)) {
      warnings.push('Some rip logs were not found on this computer. Add them on the tracker after the upload.')
    }
    return logs.length > 0 ? logs : undefined
  }

  private async saveTorrent(
    cfg: Config,
    torrentData: Uint8Array,
    preview: SourcePreview,
    targetId: UploadTrackerId
  ): Promise<string | null> {
    const dir = cfg.directories.torrents.trim()
    if (!dir) return null
    await mkdir(dir, { recursive: true })
    const path = join(dir, torrentFileName(preview.releaseFolderName || `crosspost-${preview.sourceTorrentId}`, trackerCode(targetId)))
    await writeFile(path, torrentData)
    return path
  }

  private async seed(cfg: Config, torrentData: Uint8Array, savePath: string | null, warnings: string[]): Promise<boolean> {
    if (!cfg.torrentClient.enabled) {
      warnings.push('qBittorrent is not enabled, so the torrent was not added for seeding.')
      return false
    }
    if (!savePath) {
      warnings.push('The release files were not found, so the torrent was not added to qBittorrent.')
      return false
    }
    try {
      const client = createQBittorrentClient(cfg.torrentClient)
      await client.login()
      await client.addTorrent(torrentData, {
        savePath,
        category: cfg.torrentClient.category.trim() || undefined,
        paused: cfg.torrentClient.startPaused
      })
      const added = await waitForTorrent(client, infoHash(bencode.decode(torrentData) as unknown as TorrentMeta))
      if (!added) warnings.push('qBittorrent accepted the torrent but does not have it.')
      return Boolean(added)
    } catch (err) {
      warnings.push(`Could not add the torrent to qBittorrent: ${message(err)}`)
      return false
    }
  }
}

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

async function isDirectory(path: string): Promise<boolean> {
  return stat(path).then((info) => info.isDirectory(), () => false)
}

function coverExtension(url: string): string {
  const extension = extname(new URL(url).pathname).toLowerCase()
  return ['.jpg', '.jpeg', '.png', '.gif', '.webp'].includes(extension) ? extension : '.jpg'
}
