import type { TrackerConfig } from '@shared/types/config'
import { DESIGAANE_RELEASE_TYPES } from '@shared/upload/releaseTypes'
import { createGazelleTracker } from './factory'
import { GazelleClient } from './gazelle'
import type { TrackerRateLimits } from './types'

export { DESIGAANE_RELEASE_TYPES }

export const DESIGAANE_RATE_LIMITS: TrackerRateLimits = {
  session: { maxRequests: 5, windowMs: 10_000 },
  apiKey: { maxRequests: 5, windowMs: 10_000 }
}

/**
 * DesiGaane (desigaane.rocks) is a Gazelle fork. It behaves like Orpheus for
 * uploads (API-key multipart POST to `?action=upload`), but its API expects the
 * key in the `token <key>` scheme rather than the bare key RED and OPS accept.
 */
export class DesigaaneClient extends GazelleClient {}

export function createDesigaaneTracker(cfg: TrackerConfig, timeoutMs = 10_000) {
  const client = new DesigaaneClient({
    trackerId: 'desigaane',
    siteUrl: cfg.siteUrl,
    announceUrl: cfg.announceUrl,
    apiKey: cfg.apiKey,
    apiKeyPrefix: 'token ',
    sessionCookie: cfg.sessionCookie,
    releaseTypes: DESIGAANE_RELEASE_TYPES,
    rateLimits: DESIGAANE_RATE_LIMITS,
    timeoutMs
  })

  return createGazelleTracker('desigaane', cfg, client)
}
