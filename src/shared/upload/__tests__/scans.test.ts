import { describe, expect, it } from 'vitest'
import {
  DEFAULT_RELEASE_TEMPLATE,
  RELEASE_DESCRIPTION_SAMPLES,
  checkReleaseTemplate,
  renderReleaseDescription
} from '../releaseDescription'
import { SCANS_PLACEHOLDER, makeScansBbcode, substituteScansBbcode } from '../scans'

const cdScans = RELEASE_DESCRIPTION_SAMPLES.find((sample) => sample.id === 'cd-scans')!

describe('makeScansBbcode', () => {
  it('wraps hosted image URLs in the centred Scans block', () => {
    expect(makeScansBbcode(['https://i/a.jpg', 'https://i/b.jpg'])).toBe(
      'Scans [hide=-][align=center]\n[img]https://i/a.jpg[/img]\n[img]https://i/b.jpg[/img]\n[/align][/hide]'
    )
  })

  it('is empty without scans', () => {
    expect(makeScansBbcode([])).toBe('')
    expect(makeScansBbcode(['   '])).toBe('')
  })
})

describe('scans in the release template', () => {
  it('puts the placeholder above the footer for a CD with scans', () => {
    const text = renderReleaseDescription(DEFAULT_RELEASE_TEMPLATE, cdScans.input)
    expect(text).toContain(`[url=https://www.discogs.com/release/1]Discogs[/url]\n\n${SCANS_PLACEHOLDER}\n[hr] `)
  })

  it('leaves no placeholder without scans', () => {
    const text = renderReleaseDescription(DEFAULT_RELEASE_TEMPLATE, { ...cdScans.input, scanCount: 0 })
    expect(text).not.toContain('Scans')
    expect(text).not.toContain('\n\n[hr]')
  })

  it('swaps the placeholder for the hosted block, or closes the gap', () => {
    const text = renderReleaseDescription(DEFAULT_RELEASE_TEMPLATE, cdScans.input)
    const block = makeScansBbcode(['https://i/a.jpg'])
    expect(substituteScansBbcode(text, block)).toContain(`\n\n${block}\n[hr] `)
    const empty = substituteScansBbcode(text, '')
    expect(empty).not.toContain('Scans')
    expect(empty).not.toMatch(/\n{3}/)
    expect(substituteScansBbcode('[hr] footer', 'anything')).toBe('[hr] footer')
  })

  it('warns when a template leaves scans out, only for samples that have them', () => {
    const check = checkReleaseTemplate('{{ spectrals }}', RELEASE_DESCRIPTION_SAMPLES)
    const warned = check.samples
      .filter((sample) => sample.problems.some((problem) => problem.message.includes('{{ scans }}')))
      .map((sample) => sample.id)
    expect(warned).toEqual(['cd-scans'])
  })
})
