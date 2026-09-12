/** Project links and the shared "Uploaded with Avaroha" credit line. */
const AVAROHA_LOGO_URL = 'https://i.ibb.co/xKhqGPv3/avaroha-logo.png'
const AVAROHA_PROJECT_URL = 'https://github.com/viseriondragon/avaroha'

/**
 * The "Uploaded with Avaroha" credit: the logo followed by the pink linked
 * project name. Shared by the upload release description footer and the crosspost
 * banner so both stay in sync. Callers prefix it with `[hr] ` where a rule is
 * wanted above it.
 */
export function avarohaCreditLine(): string {
  return (
    `[img]${AVAROHA_LOGO_URL}[/img] ` +
    `[b] Uploaded with [color=pink] [url=${AVAROHA_PROJECT_URL}] Avaroha [/url] [/color] [/b]`
  )
}
