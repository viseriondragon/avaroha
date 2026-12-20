import { describe, expect, it } from 'vitest'
import { SCANS_PLACEHOLDER } from '@shared/upload/scans'
import { addScanPaths, removeScanPath, setScansBbcode } from '../scans'
import { restoreState, snapshot } from '../snapshot'
import { newState, selectSourcePath, type State } from '../state'

function draft(): State {
  return selectSourcePath(newState(), '/music/Album')
}

describe('hand-picked scans', () => {
  it('adds images in order without duplicates and removes them', () => {
    let state = addScanPaths(draft(), ['/a/front.jpg', '/a/back.png', '/a/front.jpg', '/a/notes.txt'])
    state = addScanPaths(state, ['/a/back.png', '/a/disc.webp'])
    expect(state.draft.scanPaths).toEqual(['/a/front.jpg', '/a/back.png', '/a/disc.webp'])
    expect(removeScanPath(state, '/a/back.png').draft.scanPaths).toEqual(['/a/front.jpg', '/a/disc.webp'])
    expect(removeScanPath(state, '/a/missing.jpg')).toBe(state)
  })

  it('ignores scans before a release is chosen', () => {
    const empty = newState()
    expect(addScanPaths(empty, ['/a/front.jpg'])).toBe(empty)
  })

  it('survives a restart', () => {
    const state = addScanPaths(draft(), ['/a/front.jpg'])
    expect(restoreState('/workspace/upload-1/Album', snapshot(state)).draft.scanPaths).toEqual(['/a/front.jpg'])
  })

  it('puts the hosted block into every format description', () => {
    const base = draft()
    const state: State = {
      ...base,
      upload: {
        ...base.upload,
        formats: [{
          id: 'source',
          label: 'FLAC',
          folderPath: '/w',
          format: 'FLAC',
          bitrate: 'Lossless',
          otherBitrate: '',
          vbr: false,
          releaseDesc: `Info\n\n${SCANS_PLACEHOLDER}\n[hr] footer`,
          logfileNames: []
        }]
      }
    }
    const next = setScansBbcode(state, 'Scans [hide=-]x[/hide]')
    expect(next.upload.scanBbcode).toBe('Scans [hide=-]x[/hide]')
    expect(next.upload.formats?.[0]?.releaseDesc).toBe('Info\n\nScans [hide=-]x[/hide]\n[hr] footer')
  })
})
