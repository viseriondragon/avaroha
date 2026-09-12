import type { UploadTrackerId } from '../trackers'

/**
 * Cross-tracker release-type id translation for crossposting.
 *
 * Gazelle trackers agree on most numeric release-type ids but not all: OPS puts
 * Demo at 10 and DJ Mix at 17 and has a Split (12); RED puts Demo at 17, DJ Mix
 * at 19, and has no Split. DesiGaane follows RED's numbering. So the only real
 * translation is OPS <-> RED-numbering; RED <-> DG is the identity.
 *
 * Tables mirror redcurry.rb's ops_to_red / red_to_ops maps. Anything unmapped
 * (e.g. OPS Split 12 -> RED) falls back to Unknown (21).
 */
const OPS_TO_RED: Record<number, number> = {
  1: 1,
  3: 3,
  5: 5,
  6: 6,
  7: 7,
  8: 21,
  9: 9,
  10: 17,
  11: 11,
  12: 21,
  13: 13,
  14: 14,
  15: 15,
  16: 16,
  17: 19,
  18: 18,
  21: 21
}

const RED_TO_OPS: Record<number, number> = {
  1: 1,
  3: 3,
  5: 5,
  6: 6,
  7: 7,
  9: 9,
  11: 11,
  13: 13,
  14: 14,
  15: 15,
  16: 16,
  17: 10,
  18: 18,
  19: 17,
  21: 21
}

const UNKNOWN_RELEASE_TYPE = 21

/** OPS uses its own numbering; RED and DesiGaane share RED's numbering. */
function numbering(trackerId: UploadTrackerId): 'ops' | 'red' {
  return trackerId === 'orpheus' ? 'ops' : 'red'
}

/** Translate a source release-type id into the target tracker's id space. */
export function crosswalkReleaseType(
  sourceReleaseTypeId: number,
  sourceTrackerId: UploadTrackerId,
  targetTrackerId: UploadTrackerId
): number {
  const from = numbering(sourceTrackerId)
  const to = numbering(targetTrackerId)
  if (from === to) return sourceReleaseTypeId
  if (from === 'ops') return OPS_TO_RED[sourceReleaseTypeId] ?? UNKNOWN_RELEASE_TYPE
  return RED_TO_OPS[sourceReleaseTypeId] ?? UNKNOWN_RELEASE_TYPE
}

/**
 * OPS labels Blu-Ray audio as "BD"; RED and DesiGaane call it "Blu-Ray".
 * Everything else passes through unchanged.
 */
export function normalizeMediaForTarget(media: string, targetTrackerId: UploadTrackerId): string {
  if (targetTrackerId === 'orpheus') return media === 'Blu-Ray' ? 'BD' : media
  return media === 'BD' ? 'Blu-Ray' : media
}
