import { readdir } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'

const SCAN_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp'])

/** Locate a `scans` subfolder (any casing) directly under the release folder. */
async function findScansDir(sourcePath: string): Promise<string | null> {
  if (!sourcePath) return null
  try {
    const entries = await readdir(sourcePath, { withFileTypes: true })
    const dir = entries.find((e) => e.isDirectory() && e.name.toLowerCase() === 'scans')
    return dir ? join(sourcePath, dir.name) : null
  } catch {
    return null
  }
}

/** Images inside the release's `scans/` folder, filename-sorted. */
export async function autoScanImages(sourcePath: string): Promise<string[]> {
  const dir = await findScansDir(sourcePath)
  if (!dir) return []
  try {
    const entries = await readdir(dir, { withFileTypes: true })
    return entries
      .filter((e) => e.isFile() && SCAN_EXTENSIONS.has(extname(e.name).toLowerCase()))
      .map((e) => join(dir, e.name))
      .sort((a, b) => basename(a).localeCompare(basename(b)))
  } catch {
    return []
  }
}

/**
 * Every scan image for a release: the auto-detected `scans/` folder first, then
 * any the user added by hand — deduped and in order.
 */
export async function listScanImages(
  sourcePath: string,
  manualPaths: readonly string[]
): Promise<string[]> {
  const auto = await autoScanImages(sourcePath)
  const seen = new Set<string>()
  const result: string[] = []
  for (const path of [...auto, ...manualPaths]) {
    const key = path.trim()
    if (!key || seen.has(key)) continue
    seen.add(key)
    result.push(key)
  }
  return result
}
