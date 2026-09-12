import { catboxProvider } from './catbox'
import { imgbbProvider } from './imgbb'
import type { CoverImageHostId, ImageHostProvider } from './provider'
import { redactedProvider } from './redacted'

export const imageHostProviders: ImageHostProvider[] = [
  imgbbProvider,
  catboxProvider,
  redactedProvider
]

export const imageHostProviderById: Record<CoverImageHostId, ImageHostProvider> = {
  imgbb: imgbbProvider,
  catbox: catboxProvider,
  redacted: redactedProvider
}
