import type { TranscodeEncoding } from '../types/upload'

/** Stores and streaming services offered for the `{provider}` folder token. */
export const UPLOAD_PROVIDER_OPTIONS = ['Apple Music', 'Tidal', 'Deezer', 'Qobuz'] as const

/** Fields that name the bit depth, so `{format}` stays a plain "FLAC" beside them. */
export const BIT_DEPTH_FIELDS: readonly string[] = ['bitDepth', 'bitDepthRate']

/** `16Bit-44.1-kHz` / `24Bit-96-kHz`, the `{bitDepthRate}` value. */
const QUALITY_TOKEN = /\b(16|24)Bit-(\d+(?:\.\d)?)-kHz\b/

export interface ProviderTokenInput {
  provider?: string
  encoding?: TranscodeEncoding
  highestBitDepth?: number
  highestSampleRate?: number
}

/** `{provider}`, `{bitDepth}`, `{sampleRate}` and `{bitDepthRate}`; empty when unknown. */
export function providerTokens(input: ProviderTokenInput): Record<string, string> {
  const depth = bitDepth(input.encoding, input.highestBitDepth)
  const rate = sampleRateKhz(input.highestSampleRate)
  return {
    provider: input.provider?.trim() ?? '',
    bitDepth: depth ? String(depth) : '',
    sampleRate: rate,
    bitDepthRate: depth && rate ? `${depth}Bit-${rate}-kHz` : ''
  }
}

function bitDepth(encoding: TranscodeEncoding | undefined, highestBitDepth?: number): number | undefined {
  if (encoding === '24bit Lossless') return 24
  if (encoding === 'Lossless') return 16
  if (highestBitDepth && highestBitDepth >= 24) return 24
  if (highestBitDepth && highestBitDepth > 0) return 16
  return undefined
}

/** 44100 → "44.1", 96000 → "96". */
export function sampleRateKhz(hz?: number): string {
  if (!hz || !Number.isFinite(hz) || hz <= 0) return ''
  return String(Number((hz / 1000).toFixed(1)))
}

/**
 * The MP3 folder name for a source name that carries a quality token: the
 * token becomes the bitrate and FLAC becomes MP3. Undefined without a token.
 */
export function projectMp3QualityToken(folderName: string, bitrate: string): string | undefined {
  if (!QUALITY_TOKEN.test(folderName)) return undefined
  const value = folderName.replace(QUALITY_TOKEN, bitrate)
  const lossless = /(24 ?bit )?(FLAC|Lossless)/i
  return lossless.test(value) ? value.replace(lossless, 'MP3') : `${value} [MP3]`
}

/**
 * The downconverted folder name for a source name that carries a quality
 * token: only the token changes. Undefined without a token.
 */
export function projectDownconvertQualityToken(
  folderName: string,
  targetBitDepth: number,
  targetSampleRateHz?: number | null
): string | undefined {
  const match = QUALITY_TOKEN.exec(folderName)
  if (!match) return undefined
  const rate = sampleRateKhz(targetSampleRateHz ?? undefined) || match[2]
  const value = folderName.replace(QUALITY_TOKEN, `${targetBitDepth}Bit-${rate}-kHz`)
  return targetBitDepth === 16 ? value.replace(/24 ?bit FLAC/i, 'FLAC') : value
}

/**
 * Empty fields inside a `{…}` group leave runs of separators behind:
 * `{Label, , WEB}` becomes `{Label, WEB}`. Only runs that contain a comma or
 * semicolon collapse, so values like "16Bit-44.1-kHz" keep their own dashes.
 */
export function collapseEmptyFields(inner: string): string {
  return inner
    .replace(/[\s,;:/_-]*[,;][\s,;:/_-]*/g, ', ')
    .replace(/\s{2,}/g, ' ')
}
