/**
 * The CD "Scans" block: hosted scan images appended to the release description.
 *
 * Like spectrals, the images are hosted at submit rather than on every report
 * rebuild, so the description carries a placeholder that `substituteScansBbcode`
 * swaps for the real block (or drops entirely when there are no scans).
 */
export const SCANS_PLACEHOLDER =
  'Scans [hide=-]Cover scans will be hosted and inserted at submit time.[/hide]'

/** Render hosted scan image URLs into the CD "Scans" block. Empty when there are none. */
export function makeScansBbcode(urls: readonly string[]): string {
  const images = urls.map((url) => url.trim()).filter(Boolean)
  if (images.length === 0) return ''
  const body = images.map((url) => `[img]${url}[/img]`).join('\n')
  return `Scans [hide=-][align=center]\n${body}\n[/align][/hide]`
}

/**
 * Replace the scans placeholder with the hosted block. An empty block drops the
 * placeholder and the blank line before it, so a scan-less CD reads clean.
 */
export function substituteScansBbcode(description: string, bbcode: string): string {
  const withSeparator = `\n\n${SCANS_PLACEHOLDER}`
  const replacement = bbcode.trim() === '' ? '' : `\n\n${bbcode}`
  if (description.includes(withSeparator)) {
    return description.replace(withSeparator, replacement)
  }
  // The separator may have been edited away; still honour the placeholder.
  if (description.includes(SCANS_PLACEHOLDER)) {
    return description.replace(SCANS_PLACEHOLDER, bbcode.trim() === '' ? '' : bbcode)
  }
  return description
}

/**
 * Preview the description: keep the scans placeholder visible while there are
 * scans to host (so the user sees they are queued), and hide it otherwise.
 */
export function scansDescriptionPreview(description: string, hasScans: boolean): string {
  return hasScans ? description : substituteScansBbcode(description, '')
}
