import type { TrackerConfig } from '@shared/types/config'
import { releaseTypesFor } from '@shared/upload/releaseTypes'
import { createGazelleTracker } from './factory'
import { GazelleClient } from './gazelle'
import type { TrackerRateLimits } from './types'

export const DESIGAANE_RATE_LIMITS: TrackerRateLimits = {
  windowMs: 10_000,
  maxRequests: { session: 5, apiKey: 5 }
}

/**
 * DesiGaane is a Gazelle fork that uploads like Orpheus (multipart POST to
 * `ajax.php?action=upload`), but expects the API key as `token <key>`.
 */
export function createDesigaaneTracker(cfg: TrackerConfig, timeoutMs = 10_000, beforeRequest?: () => void) {
  const client = new GazelleClient({
    trackerId: 'desigaane',
    siteUrl: cfg.siteUrl,
    announceUrl: cfg.announceUrl,
    apiKey: cfg.apiKey,
    apiKeyPrefix: 'token ',
    sessionCookie: cfg.sessionCookie,
    releaseTypes: releaseTypesFor('desigaane'),
    rateLimits: DESIGAANE_RATE_LIMITS,
    timeoutMs,
    beforeRequest
  })

  return createGazelleTracker('desigaane', cfg, client)
}
