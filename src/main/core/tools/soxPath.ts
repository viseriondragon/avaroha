import { copyFile, mkdir, mkdtemp, rename, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, extname, join } from 'node:path'

/** True when every character is ASCII, i.e. safe for SoX on Windows. */
export function isAsciiPath(value: string): boolean {
  // eslint-disable-next-line no-control-regex
  return /^[\x00-\x7F]*$/.test(value)
}

export interface SoxFile {
  path: string
  kind: 'input' | 'output'
}

/**
 * Run a SoX command with ASCII-safe paths.
 *
 * SoX on Windows opens files through the narrow (ANSI codepage) C runtime, so
 * any non-ASCII character in a path — Japanese, a fullwidth colon, Polish or
 * Hindi diacritics — makes it fail to open the file. When every path is ASCII,
 * or on macOS/Linux, the command runs against the real paths. Otherwise each
 * non-ASCII path is redirected through an ASCII temp directory: inputs are
 * copied in, outputs are written there and moved back afterwards. `runCommand`
 * receives a map from each real path to the path it must pass to SoX.
 */
export async function runWithAsciiPaths<T>(
  files: SoxFile[],
  runCommand: (resolved: Map<string, string>) => Promise<T>
): Promise<T> {
  const identity = new Map(files.map((file) => [file.path, file.path]))
  const anyNonAscii = process.platform === 'win32' && files.some((file) => !isAsciiPath(file.path))
  if (!anyNonAscii) {
    return runCommand(identity)
  }

  const dir = await mkdtemp(join(tmpdir(), 'avaroha-sox-'))
  const resolved = new Map<string, string>()
  const moveBack: Array<[string, string]> = []
  try {
    let index = 0
    for (const file of files) {
      if (isAsciiPath(file.path)) {
        resolved.set(file.path, file.path)
        continue
      }
      const tempPath = join(dir, `${file.kind}-${index++}${extname(file.path)}`)
      resolved.set(file.path, tempPath)
      if (file.kind === 'input') {
        await copyFile(file.path, tempPath)
      } else {
        moveBack.push([tempPath, file.path])
      }
    }

    const result = await runCommand(resolved)
    for (const [from, to] of moveBack) await moveFile(from, to)
    return result
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

async function moveFile(from: string, to: string): Promise<void> {
  await mkdir(dirname(to), { recursive: true })
  try {
    await rename(from, to)
  } catch {
    // Temp and destination can sit on different volumes; copy across then drop.
    await copyFile(from, to)
    await rm(from, { force: true })
  }
}
