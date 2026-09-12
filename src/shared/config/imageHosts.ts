import {
  COVER_IMAGE_HOST_IDS,
  type Config,
  type CoverImageHostId
} from '@shared/types/config'
import { canEnableRedactedImageHost } from '@shared/config/trackers'
import type { UploadTrackerId } from '@shared/trackers'

const SPECTRAL_UPLOAD_HOSTS = new Set(['imgbb', 'catbox'])
const COVER_IMAGE_HOSTS = new Set<CoverImageHostId>(COVER_IMAGE_HOST_IDS)

export type TrackerImageHostTarget = UploadTrackerId

export function supportsSpectralUpload(host: string): boolean {
  return SPECTRAL_UPLOAD_HOSTS.has(host)
}

export function isCoverImageHostId(host: string): host is CoverImageHostId {
  return COVER_IMAGE_HOSTS.has(host as CoverImageHostId)
}

export function enabledImageHostOptions(cfg: Config): string[] {
  const options: string[] = []
  if (cfg.imageHosts.imgbb.enabled) options.push('imgbb')
  if (cfg.imageHosts.catbox.enabled) options.push('catbox')
  if (canEnableRedactedImageHost(cfg)) options.push('redacted')
  return options
}

export function enabledSpectralImageHostOptions(cfg: Config): string[] {
  return enabledImageHostOptions(cfg).filter(supportsSpectralUpload)
}

export function coverImageHostOptions(cfg: Config, tracker: TrackerImageHostTarget): string[] {
  const options = enabledImageHostOptions(cfg)
  if (tracker === 'redacted') return options
  return options.filter((host) => host !== 'redacted')
}

export function isValidCoverImageHost(
  cfg: Config,
  tracker: TrackerImageHostTarget,
  host: string
): boolean {
  if (host === '') return true
  if (host === 'redacted') {
    // Match the availability rule used to offer the host (enabledImageHostOptions):
    // an API key alone is not enough — the Redacted tracker must be fully
    // configured, or validation would greenlight a host that is never usable.
    return tracker === 'redacted' && canEnableRedactedImageHost(cfg)
  }
  return coverImageHostOptions(cfg, tracker).includes(host)
}

export function sanitizeCoverImageHosts(cfg: Config): void {
  if (!isValidCoverImageHost(cfg, 'redacted', cfg.trackers.redacted.coverImageHost)) {
    cfg.trackers.redacted.coverImageHost = ''
  }
  if (!isValidCoverImageHost(cfg, 'orpheus', cfg.trackers.orpheus.coverImageHost)) {
    cfg.trackers.orpheus.coverImageHost = ''
  }
  if (!isValidCoverImageHost(cfg, 'desigaane', cfg.trackers.desigaane.coverImageHost)) {
    cfg.trackers.desigaane.coverImageHost = ''
  }
}
