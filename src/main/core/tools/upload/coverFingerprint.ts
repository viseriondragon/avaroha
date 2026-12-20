import { stat } from 'node:fs/promises'

/**
 * Size and modification time of a cover file. The cover always has the same
 * name, so only this tells a replaced cover from the one already hosted.
 * Empty when the file cannot be read.
 */
export async function coverFingerprint(coverPath: string): Promise<string> {
  try {
    const info = await stat(coverPath)
    return `${info.size}:${Math.round(info.mtimeMs)}`
  } catch {
    return ''
  }
}
