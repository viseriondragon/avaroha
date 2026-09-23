import { describe, expect, it, vi } from 'vitest'
import { isAsciiPath, runWithAsciiPaths, type SoxFile } from '../soxPath'

describe('isAsciiPath', () => {
  it('accepts plain ASCII paths', () => {
    expect(isAsciiPath('C:/Users/ADMIN/Music/03. Wybuch.flac')).toBe(true)
    expect(isAsciiPath('')).toBe(true)
  })

  it('rejects the paths SoX on Windows chokes on', () => {
    expect(isAsciiPath('C:/Music/Ścieżka dźwiękowa/03.flac')).toBe(false) // Polish diacritics
    expect(isAsciiPath('C:/Music/オブリビオン.flac')).toBe(false) // Japanese
    expect(isAsciiPath('C:/Music/Presents： Yoga/01.flac')).toBe(false) // fullwidth colon
    expect(isAsciiPath('C:/Music/गाने/01.flac')).toBe(false) // Devanagari
  })
})

describe('runWithAsciiPaths', () => {
  it('passes the real paths straight through when none need a temp copy', async () => {
    const run = vi.fn(async (resolved: Map<string, string>) => resolved)
    const files: SoxFile[] = [
      { path: '/in/03. Wybuch.flac', kind: 'input' },
      { path: '/out/03 Full.png', kind: 'output' }
    ]

    const resolved = await runWithAsciiPaths(files, run)

    expect(run).toHaveBeenCalledOnce()
    expect(resolved.get('/in/03. Wybuch.flac')).toBe('/in/03. Wybuch.flac')
    expect(resolved.get('/out/03 Full.png')).toBe('/out/03 Full.png')
  })
})
