import type { TemplateProblem } from './templateCheck'

/**
 * The CD "Scans" block. Like spectrals, the images are hosted at submit, so
 * the description carries this placeholder until then.
 */
export const SCANS_PLACEHOLDER =
  'Scans [hide=-]Cover scans will be hosted and inserted at submit time.[/hide]'

export const SCAN_EXTENSIONS: readonly string[] = ['.jpg', '.jpeg', '.png', '.webp']

export function isScanImagePath(path: string): boolean {
  const lower = path.toLowerCase()
  return SCAN_EXTENSIONS.some((extension) => lower.endsWith(extension))
}

/** Hosted scan image URLs as the "Scans" block. Empty when there are none. */
export function makeScansBbcode(urls: readonly string[]): string {
  const images = urls.map((url) => url.trim()).filter(Boolean)
  if (images.length === 0) return ''
  const body = images.map((url) => `[img]${url}[/img]`).join('\n')
  return `Scans [hide=-][align=center]\n${body}\n[/align][/hide]`
}

/** Swaps the placeholder for the hosted block; without scans the gap it leaves closes. */
export function substituteScansBbcode(description: string, bbcode: string): string {
  if (!description.includes(SCANS_PLACEHOLDER)) return description
  const replaced = description.replaceAll(SCANS_PLACEHOLDER, () => bbcode)
  return bbcode ? replaced : replaced.replace(/\n{3,}/g, '\n\n').trimEnd()
}

export function scansTemplateProblems(text: string, scanCount: number | undefined): TemplateProblem[] {
  if (!scanCount || text.includes(SCANS_PLACEHOLDER)) return []
  return [{ severity: 'warning', message: '{{ scans }} is missing, so CD scans will not be inserted at submit.' }]
}
