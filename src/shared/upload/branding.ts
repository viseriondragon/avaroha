const AVAROHA_LOGO_URL = 'https://i.ibb.co/xKhqGPv3/avaroha-logo.png'
export const AVAROHA_PROJECT_URL = 'https://github.com/viseriondragon/avaroha'

/**
 * The "Uploaded with Avaroha" credit: the logo, then the pink linked project
 * name. Release footers and Crosspost banners share it.
 */
export function avarohaCreditLine(): string {
  return (
    `[img]${AVAROHA_LOGO_URL}[/img] ` +
    `[b] Uploaded with [color=pink] [url=${AVAROHA_PROJECT_URL}] Avaroha [/url] [/color] [/b]`
  )
}
