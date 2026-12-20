import { isScanImagePath, substituteScansBbcode } from '@shared/upload/scans'
import type { State } from './state'

/** Adds hand-picked scan images, in order and without duplicates. */
export function addScanPaths(s: State, paths: readonly string[]): State {
  const current = s.draft.scanPaths ?? []
  const added = [...new Set(paths)].filter((path) => isScanImagePath(path) && !current.includes(path))
  if (s.draft.sourcePath === '' || added.length === 0) return s
  return { ...s, draft: { ...s.draft, scanPaths: [...current, ...added] } }
}

export function removeScanPath(s: State, path: string): State {
  const current = s.draft.scanPaths ?? []
  if (!current.includes(path)) return s
  return { ...s, draft: { ...s.draft, scanPaths: current.filter((item) => item !== path) } }
}

export function setScansBbcode(s: State, bbcode: string): State {
  return {
    ...s,
    upload: {
      ...s.upload,
      scanBbcode: bbcode,
      formats: (s.upload.formats ?? []).map((format) => ({
        ...format,
        releaseDesc: substituteScansBbcode(format.releaseDesc, bbcode)
      }))
    }
  }
}
