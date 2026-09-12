export const SOURCE_MEDIA_OPTIONS = ['WEB', 'CD'] as const

export type SourceMedia = (typeof SOURCE_MEDIA_OPTIONS)[number]

/**
 * Streaming/store sources offered for the `{provider}` naming token, plus a
 * "Custom" escape hatch for anything not listed. Most relevant for WEB releases.
 */
export const UPLOAD_PROVIDER_OPTIONS = ['Apple Music', 'Tidal', 'Deezer', 'Qobuz'] as const

export type UploadProviderPreset = (typeof UPLOAD_PROVIDER_OPTIONS)[number]
