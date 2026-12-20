import { describe, expect, it } from 'vitest'
import {
  buildFilesRenamePlan,
  previewReleaseFolderTemplate,
  projectDownconvertFolderName,
  projectMp3FolderName,
  validateReleaseFolderTemplate,
  type ReleaseFolderAudioInfo
} from '../naming'
import type { Release, TranscodeEncoding } from '../../types/upload'

const DG_TEMPLATE =
  '{artists} - {title} ({year}) [{format}] {{{label}, {provider}, {bitDepthRate}, {source}}}'

const laila: Release = {
  artists: [{ name: 'Various Artists', role: 'main' }],
  title: 'Laila Majnu',
  year: '2018',
  label: 'Zee Music'
}

function folderName(
  template: string,
  options: {
    release?: Release
    provider?: string
    encoding?: TranscodeEncoding
    audio?: ReleaseFolderAudioInfo
  } = {}
): string {
  return buildFilesRenamePlan({
    release: options.release ?? laila,
    files: {
      original: {},
      apply: {
        phase: 'idle',
        onDiskModified: false,
        stripEmbeddedCoverArt: true,
        renameReleaseFolder: true,
        renameTrackFiles: true,
        currentFolderName: 'old',
        files: []
      }
    },
    naming: {
      releaseFolderTemplate: template,
      trackFileTemplate: '{trackNumber}. {title}',
      useVariousArtistsTrackFileTemplate: true,
      variousArtistsTrackFileTemplate: '{trackNumber}. {artist} - {title}',
      multiDiscFolderTemplate: 'CD {discNumber}'
    },
    sourceMedia: 'WEB',
    encoding: options.encoding,
    audio: options.audio,
    provider: options.provider
  }).folderName
}

describe('provider and quality folder tokens', () => {
  it('accepts the Avaroha 1.x tokens', () => {
    expect(validateReleaseFolderTemplate(DG_TEMPLATE)).toEqual([])
    expect(validateReleaseFolderTemplate('{bitDepth}-{sampleRate}')).toEqual([])
  })

  it('renders the DG WEB template', () => {
    expect(folderName(DG_TEMPLATE, {
      provider: 'Apple Music',
      encoding: 'Lossless',
      audio: { highestBitDepth: 16, highestSampleRate: 44100 }
    })).toBe('Various Artists - Laila Majnu (2018) [FLAC] {Zee Music, Apple Music, 16Bit-44.1-kHz, WEB}')
  })

  it('keeps {format} plain FLAC beside a bit-depth token and uses the highest rate', () => {
    expect(folderName(DG_TEMPLATE, {
      provider: 'Qobuz',
      encoding: '24bit Lossless',
      audio: { highestBitDepth: 24, highestSampleRate: 96000, mixedSampleRate: true }
    })).toBe('Various Artists - Laila Majnu (2018) [FLAC] {Zee Music, Qobuz, 24Bit-96-kHz, WEB}')
    expect(folderName('{title} [{format}]', { encoding: '24bit Lossless' })).toBe('Laila Majnu [24bit FLAC]')
  })

  it('renders each token on its own and leaves unknown values empty', () => {
    const audio = { highestBitDepth: 24, highestSampleRate: 88200 }
    expect(folderName('{title} {bitDepth} {sampleRate}', { audio })).toBe('Laila Majnu 24 88.2')
    expect(folderName('{title} [{bitDepthRate}]', { encoding: 'Lossless' })).toBe('Laila Majnu')
    expect(folderName('{title} [{provider}]', {})).toBe('Laila Majnu')
  })

  it('closes the gaps that empty fields leave inside braces', () => {
    expect(folderName(DG_TEMPLATE, { encoding: 'Lossless' }))
      .toBe('Various Artists - Laila Majnu (2018) [FLAC] {Zee Music, WEB}')
    expect(folderName(DG_TEMPLATE, {
      encoding: '24bit Lossless',
      audio: { highestBitDepth: 24, highestSampleRate: 96000 }
    })).toBe('Various Artists - Laila Majnu (2018) [FLAC] {Zee Music, 24Bit-96-kHz, WEB}')
    expect(folderName(DG_TEMPLATE, {
      release: { ...laila, label: 'Zee Music, Ltd.' },
      encoding: 'Lossless',
      audio: { highestBitDepth: 16, highestSampleRate: 44100 }
    })).toBe('Various Artists - Laila Majnu (2018) [FLAC] {Zee Music, Ltd., 16Bit-44.1-kHz, WEB}')
  })

  it('shows the tokens in the settings preview', () => {
    const preview = previewReleaseFolderTemplate(DG_TEMPLATE)
    expect(preview.flac16).toBe('Boards of Canada - Geogaddi (2013) [FLAC] {Warp Records, Apple Music, 16Bit-44.1-kHz, WEB}')
    expect(preview.flac24).toBe('Boards of Canada - Geogaddi (2013) [FLAC] {Warp Records, Apple Music, 24Bit-96-kHz, WEB}')
    expect(preview.mp3V0).toBe('Boards of Canada - Geogaddi (2013) [MP3] {Warp Records, Apple Music, V0, WEB}')
  })
})

describe('transcode names for a quality token', () => {
  const source = 'Pritam - Brahmastra (2022) [FLAC] {Sony Music, Qobuz, 24Bit-96-kHz, WEB}'

  it('swaps the token for the MP3 bitrate', () => {
    expect(projectMp3FolderName(source, '320'))
      .toBe('Pritam - Brahmastra (2022) [MP3] {Sony Music, Qobuz, 320, WEB}')
    expect(projectMp3FolderName('Brahmastra {24Bit-96-kHz}', 'V0')).toBe('Brahmastra {V0} [MP3]')
  })

  it('swaps the token for the downconverted depth and rate', () => {
    expect(projectDownconvertFolderName(source, 16, 48, 48000))
      .toBe('Pritam - Brahmastra (2022) [FLAC] {Sony Music, Qobuz, 16Bit-48-kHz, WEB}')
    expect(projectDownconvertFolderName(source.replace('96', '176.4'), 24, 88, 88200))
      .toBe('Pritam - Brahmastra (2022) [FLAC] {Sony Music, Qobuz, 24Bit-88.2-kHz, WEB}')
    expect(projectDownconvertFolderName(source, 16, null))
      .toBe('Pritam - Brahmastra (2022) [FLAC] {Sony Music, Qobuz, 16Bit-96-kHz, WEB}')
  })

  it('leaves names without the token to the Gravlax rules', () => {
    expect(projectMp3FolderName('Album [WEB FLAC]', '320')).toBe('Album [WEB MP3 320]')
    expect(projectDownconvertFolderName('Album [WEB 24bit FLAC]', 16, 44, 44100)).toBe('Album [WEB FLAC]')
  })
})
