import { describe, expect, it } from 'vitest'
import {
  SCANS_PLACEHOLDER,
  makeScansBbcode,
  scansDescriptionPreview,
  substituteScansBbcode
} from '../scans'

describe('makeScansBbcode', () => {
  it('wraps hosted image URLs in the centered Scans block', () => {
    expect(makeScansBbcode(['https://i/a.jpg', 'https://i/b.jpg'])).toBe(
      'Scans [hide=-][align=center]\n[img]https://i/a.jpg[/img]\n[img]https://i/b.jpg[/img]\n[/align][/hide]'
    )
  })

  it('is empty when there are no scans', () => {
    expect(makeScansBbcode([])).toBe('')
    expect(makeScansBbcode(['   '])).toBe('')
  })
})

describe('substituteScansBbcode', () => {
  const desc = `[hr] footer\n\n${SCANS_PLACEHOLDER}`

  it('replaces the placeholder with the hosted block', () => {
    const block = makeScansBbcode(['https://i/a.jpg'])
    expect(substituteScansBbcode(desc, block)).toBe(`[hr] footer\n\n${block}`)
  })

  it('drops the placeholder and its blank line when there are no scans', () => {
    expect(substituteScansBbcode(desc, '')).toBe('[hr] footer')
  })

  it('leaves a description without the placeholder alone', () => {
    expect(substituteScansBbcode('[hr] footer', 'anything')).toBe('[hr] footer')
  })
})

describe('scansDescriptionPreview', () => {
  const desc = `[hr] footer\n\n${SCANS_PLACEHOLDER}`

  it('keeps the placeholder visible when there are scans to host', () => {
    expect(scansDescriptionPreview(desc, true)).toBe(desc)
  })

  it('hides the placeholder when there are no scans', () => {
    expect(scansDescriptionPreview(desc, false)).toBe('[hr] footer')
  })
})
