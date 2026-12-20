import { basename } from 'node:path'
import type { Config } from '@shared/types/config'
import { supportsSpectralUpload } from '@shared/config/imageHosts'
import { uploadSpectralImages, type CoverImageHostId } from '@main/core/tools/imagehosts/upload'
import { makeScansBbcode } from '@shared/upload/scans'
import { listScanImages } from './scanFiles'

export interface HostScansResult {
  bbcode: string
  hostedCount: number
  /** Set when the caller should stop rather than publish a half-illustrated description. */
  error?: string
}

/**
 * Host every scan image for a CD release and render the "Scans" block.
 *
 * No scans is a valid answer, not a failure — the description simply loses the
 * block. A configured host that drops an image is a failure, so a description is
 * never published missing half its scans.
 */
export async function hostScansForUpload(
  cfg: Config,
  releasePath: string,
  manualPaths: readonly string[],
  signal?: AbortSignal
): Promise<HostScansResult> {
  const files = await listScanImages(releasePath, manualPaths)
  if (files.length === 0) return { bbcode: '', hostedCount: 0 }

  const host = cfg.spectral.imageHost.trim()
  if (!host || !supportsSpectralUpload(host)) {
    return {
      bbcode: '',
      hostedCount: 0,
      error: 'No image host is configured for scans (Settings → Spectrals → Image host).'
    }
  }

  const urls = await uploadSpectralImages(cfg, host as CoverImageHostId, files, signal)
  const hosted: string[] = []
  for (let i = 0; i < files.length; i++) {
    const url = urls[i]
    if (!url) {
      return {
        bbcode: '',
        hostedCount: 0,
        error: `Failed to upload scan "${basename(files[i]!)}" to ${host}.`
      }
    }
    hosted.push(url)
  }

  return { bbcode: makeScansBbcode(hosted), hostedCount: hosted.length }
}
