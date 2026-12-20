import type { Config, TrackerConfig } from '@shared/types/config'
import { UPLOAD_TRACKER_IDS, trackerName } from '@shared/trackers'
import type { TrackerAuthMode } from '@shared/upload/validation'
import { createDesigaaneTracker } from './desigaane'
import type { GazelleClient } from './gazelle'
import { createOrpheusTracker } from './orpheus'
import { createRedactedTracker } from './redacted'
import type {
  TrackerId,
  TrackerUploadData,
  TrackerUploadFiles,
  TrackerUploadResult
} from './types'

export type { TrackerId } from './types'
export type {
  LogcheckerInput,
  LogcheckerResult,
  LogcheckerChecksum,
  TrackerUploadData,
  TrackerUploadFiles,
  TrackerUploadResult
} from './types'

export interface Tracker {
  id: TrackerId
  name: string
  client: GazelleClient
  healthcheck(mode: TrackerAuthMode, signal?: AbortSignal): Promise<void>
  upload(
    data: TrackerUploadData,
    files: TrackerUploadFiles,
    signal?: AbortSignal
  ): Promise<TrackerUploadResult>
  reportLossyMaster(
    torrentId: number,
    comment: string,
    source: string,
    signal?: AbortSignal
  ): Promise<void>
}

export interface TrackerDefinition {
  id: TrackerId
  name: string
  enabled: boolean
}

export function trackerDefinitions(cfg: Config): TrackerDefinition[] {
  return UPLOAD_TRACKER_IDS.map((id) => ({
    id,
    name: trackerName(id),
    enabled: cfg.trackers[id].enabled
  }))
}

const TRACKER_FACTORIES: Record<
  TrackerId,
  (cfg: TrackerConfig, timeoutMs?: number, beforeRequest?: () => void) => Tracker
> = {
  redacted: createRedactedTracker,
  orpheus: createOrpheusTracker,
  desigaane: createDesigaaneTracker
}

export function createTracker(
  id: TrackerId,
  cfg: TrackerConfig,
  timeoutMs?: number,
  beforeRequest?: () => void
): Tracker {
  return TRACKER_FACTORIES[id](cfg, timeoutMs, beforeRequest)
}

export function createTrackers(cfg: Config, beforeRequest?: (id: TrackerId) => void): Tracker[] {
  const timeoutMs = Math.max(1, cfg.metadataProviders.requestTimeoutSeconds || 10) * 1000
  return UPLOAD_TRACKER_IDS.map((id) =>
    createTracker(id, cfg.trackers[id], timeoutMs, () => beforeRequest?.(id))
  )
}

export function createEnabledTrackers(cfg: Config, beforeRequest?: (id: TrackerId) => void): Tracker[] {
  const definitions = trackerDefinitions(cfg)
  const byId = new Map(createTrackers(cfg, beforeRequest).map((t) => [t.id, t]))
  return definitions.filter((d) => d.enabled).map((d) => byId.get(d.id)!).filter(Boolean)
}
