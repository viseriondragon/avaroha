import { readdir, stat } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { isScanImagePath } from '@shared/upload/scans'

/** A `scans` folder (any casing) directly inside the release folder. */
async function findScansDir(releasePath: string): Promise<string | null> {
  if (!releasePath) return null
  try {
    const entries = await readdir(releasePath, { withFileTypes: true })
    const dir = entries.find((entry) => entry.isDirectory() && entry.name.toLowerCase() === 'scans')
    return dir ? join(releasePath, dir.name) : null
  } catch {
    return null
  }
}

/** Images in the release's `scans` folder, sorted by name. */
export async function autoScanImages(releasePath: string): Promise<string[]> {
  const dir = await findScansDir(releasePath)
  if (!dir) return []
  try {
    const entries = await readdir(dir, { withFileTypes: true })
    return entries
      .filter((entry) => entry.isFile() && isScanImagePath(entry.name))
      .map((entry) => join(dir, entry.name))
      .sort((a, b) => basename(a).localeCompare(basename(b)))
  } catch {
    return []
  }
}

/**
 * Every scan for a release: the `scans` folder first, then images the user
 * added by hand that still exist, without duplicates.
 */
export async function listScanImages(releasePath: string, manualPaths: readonly string[]): Promise<string[]> {
  const result: string[] = []
  const seen = new Set<string>()
  for (const path of [...await autoScanImages(releasePath), ...manualPaths]) {
    const key = path.trim()
    if (!key || seen.has(key) || !isScanImagePath(key)) continue
    if (!(await stat(key).then((info) => info.isFile(), () => false))) continue
    seen.add(key)
    result.push(key)
  }
  return result
}
