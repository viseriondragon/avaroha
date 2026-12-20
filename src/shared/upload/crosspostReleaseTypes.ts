import type { UploadTrackerId } from '../trackers'
import { releaseTypesFor } from './releaseTypes'

const UNKNOWN = 'Unknown'

/** The release type's name on the source tracker. */
export function releaseTypeName(trackerId: UploadTrackerId, id: number): string {
  return Object.entries(releaseTypesFor(trackerId)).find(([, value]) => value === id)?.[0] ?? UNKNOWN
}

/**
 * Translate a release type between trackers by name: OPS numbers Demo, DJ Mix
 * and Split differently from RED and DG. A type the target lacks becomes Unknown.
 */
export function crosswalkReleaseType(
  sourceReleaseTypeId: number,
  sourceTrackerId: UploadTrackerId,
  targetTrackerId: UploadTrackerId
): number {
  const target = releaseTypesFor(targetTrackerId)
  return target[releaseTypeName(sourceTrackerId, sourceReleaseTypeId)] ?? target[UNKNOWN] ?? 21
}

/** OPS calls Blu-ray audio "BD"; RED and DG call it "Blu-Ray". */
export function normalizeMediaForTarget(media: string, targetTrackerId: UploadTrackerId): string {
  if (targetTrackerId === 'orpheus') return media === 'Blu-Ray' ? 'BD' : media
  return media === 'BD' ? 'Blu-Ray' : media
}
