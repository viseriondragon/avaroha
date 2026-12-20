import { chmod, constants, copyFile, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

export const PRE_V2_CONFIG_BACKUP = 'config.pre-v2.json'

/**
 * Copies an Avaroha 1.x config.json aside before v2 rewrites it. Only 1.x
 * files lack the `descriptions` section, and an existing copy is never
 * replaced, so this happens once per install.
 */
export async function backupPreV2Config(configPath: string): Promise<boolean> {
  let raw: unknown
  try {
    raw = JSON.parse(await readFile(configPath, 'utf8'))
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return false
    throw err
  }
  if (!raw || typeof raw !== 'object' || 'descriptions' in raw) return false

  const target = join(dirname(configPath), PRE_V2_CONFIG_BACKUP)
  try {
    await copyFile(configPath, target, constants.COPYFILE_EXCL)
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'EEXIST') return false
    throw err
  }
  await chmod(target, 0o600)
  return true
}
