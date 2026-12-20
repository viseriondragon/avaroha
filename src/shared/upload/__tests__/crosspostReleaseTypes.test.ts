import { describe, expect, it } from 'vitest'
import {
  crosswalkReleaseType,
  normalizeMediaForTarget
} from '../crosspostReleaseTypes'

describe('crosswalkReleaseType', () => {
  it('is identity within the same numbering space (RED <-> DG)', () => {
    expect(crosswalkReleaseType(17, 'redacted', 'desigaane')).toBe(17) // Demo stays 17
    expect(crosswalkReleaseType(19, 'desigaane', 'redacted')).toBe(19) // DJ Mix stays 19
    expect(crosswalkReleaseType(1, 'redacted', 'redacted')).toBe(1)
  })

  it('translates OPS -> RED/DG numbering', () => {
    expect(crosswalkReleaseType(10, 'orpheus', 'redacted')).toBe(17) // OPS Demo -> RED Demo
    expect(crosswalkReleaseType(17, 'orpheus', 'desigaane')).toBe(19) // OPS DJ Mix -> RED DJ Mix
    expect(crosswalkReleaseType(1, 'orpheus', 'redacted')).toBe(1) // Album unchanged
  })

  it('translates RED/DG -> OPS numbering', () => {
    expect(crosswalkReleaseType(17, 'redacted', 'orpheus')).toBe(10) // RED Demo -> OPS Demo
    expect(crosswalkReleaseType(19, 'desigaane', 'orpheus')).toBe(17) // RED DJ Mix -> OPS DJ Mix
  })

  it('falls back to Unknown (21) for types that do not exist on the target', () => {
    expect(crosswalkReleaseType(12, 'orpheus', 'redacted')).toBe(21) // OPS Split has no RED equivalent
    expect(crosswalkReleaseType(999, 'orpheus', 'redacted')).toBe(21)
  })
})

describe('normalizeMediaForTarget', () => {
  it('maps Blu-Ray to BD for OPS and back for RED/DG', () => {
    expect(normalizeMediaForTarget('Blu-Ray', 'orpheus')).toBe('BD')
    expect(normalizeMediaForTarget('BD', 'redacted')).toBe('Blu-Ray')
    expect(normalizeMediaForTarget('BD', 'desigaane')).toBe('Blu-Ray')
  })

  it('passes other media through unchanged', () => {
    expect(normalizeMediaForTarget('WEB', 'orpheus')).toBe('WEB')
    expect(normalizeMediaForTarget('CD', 'redacted')).toBe('CD')
  })
})
