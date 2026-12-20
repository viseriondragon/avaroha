import { trackerCode } from '../trackers'
import type { ReleaseAudioProfile, SourceMedia, UploadTrackerId } from '../types/upload'

export function isMixedAudio(profile: ReleaseAudioProfile | undefined): boolean {
  return Boolean(profile?.mixedBitDepth || profile?.mixedSampleRate)
}

export function mixedWebTrackerGuidance(
  sourceMedia: SourceMedia | '',
  profile: ReleaseAudioProfile | undefined,
  trackerIds: readonly UploadTrackerId[]
): string | null {
  if (sourceMedia !== 'WEB' || !isMixedAudio(profile)) return null
  // DG follows RED: keep the proof in case staff ask for it.
  const proofKeepers = (['redacted', 'desigaane'] as const)
    .filter((id) => trackerIds.includes(id))
    .map(trackerCode)
    .join(' and ')
  const red = proofKeepers !== ''
  const ops = trackerIds.includes('orpheus')
  if (red && ops) {
    return `Keep the retailer receipt and album information for ${proofKeepers}. Submit that proof directly in a lossy master approval request report on OPS, including for a FLAC-only hybrid release. Use Avaroha’s lossy-master report only for an actual lossy master. Avaroha cannot verify the proof, report, or approval.`
  }
  if (red) {
    return `Keep the retailer receipt and album information showing that the mixed files came from the retailer. ${proofKeepers} staff may request them. Avaroha cannot verify this proof.`
  }
  if (ops) {
    return 'Submit proof that the retailer supplied the mixed files directly in a lossy master approval request report on OPS, including for a FLAC-only hybrid release. Avaroha cannot verify the proof, report, or approval.'
  }
  return null
}
