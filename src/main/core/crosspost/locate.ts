import { stat } from 'node:fs/promises'
import { join } from 'node:path'

async function isDirectory(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory()
  } catch {
    return false
  }
}

/**
 * Find a release's data on disk by its folder name under the configured
 * directories, so a byte-exact target torrent can be built and seeded. Returns
 * the first match, or null when the files are not present locally.
 */
export async function locateReleaseFolder(
  folderName: string,
  candidateDirs: Array<string | undefined>
): Promise<string | null> {
  if (!folderName.trim()) return null
  for (const dir of candidateDirs) {
    if (!dir || !dir.trim()) continue
    const candidate = join(dir, folderName)
    if (await isDirectory(candidate)) return candidate
  }
  return null
}
