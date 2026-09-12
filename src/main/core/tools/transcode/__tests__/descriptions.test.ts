import { describe, expect, it } from 'vitest'
import { SOURCE_TORRENT_PLACEHOLDER } from '@main/core/tools/upload/descriptions'
import { generateConversionDescription } from '../flacConvert'
import { generateTranscodeDescription } from '../mp3'

describe('generateTranscodeDescription', () => {
  it('hides the source placeholder link and the transcode command, with the Avaroha footer', () => {
    const desc = generateTranscodeDescription('V0')
    expect(desc).toContain(`[b]Source[/b] [hide= -] [url]${SOURCE_TORRENT_PLACEHOLDER}[/url][/hide]`)
    expect(desc).not.toContain('More info')
    expect(desc).toContain(
      '[b]Transcode process:[/b] [hide= -] [code]flac -Vdsc -- input.flac | lame -S -V 0 --vbr-new --ignore-tag-errors - output.mp3[/code][/hide]'
    )
    expect(desc).toContain(
      '[hr] [img]https://i.ibb.co/xKhqGPv3/avaroha-logo.png[/img] [b] Uploaded with [color=pink] [url=https://github.com/viseriondragon/avaroha] Avaroha [/url] [/color] [/b]'
    )
  })
})

describe('generateConversionDescription', () => {
  it('renders a colored quality line, hidden source + command, and Avaroha footer', () => {
    const desc = generateConversionDescription(48000, 16)
    expect(desc).toContain('[b]16 bit [color=#2E86C1]48.00[/color] kHz[/b]')
    expect(desc).toContain(`[b]Source[/b] [hide= -] [url]${SOURCE_TORRENT_PLACEHOLDER}[/url][/hide]`)
    expect(desc).toContain(
      '[b]Transcode process:[/b] [hide= -] [code]sox input.flac -R -G -b 16 output.flac rate -v -L 48000 dither[/code][/hide]'
    )
    expect(desc).not.toContain('More info')
    expect(desc).toContain('[hr] [img]https://i.ibb.co/xKhqGPv3/avaroha-logo.png[/img]')
  })

  it('returns nothing when sample rate is missing', () => {
    expect(generateConversionDescription(null, 16)).toBe('')
  })
})
