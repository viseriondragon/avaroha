import { Show } from 'solid-js'
import type { JSX } from '@solidjs/web'
import musicBrainzIcon from '../assets/providers/musicbrainz.svg'
import deezerIcon from '../assets/providers/deezer.svg'
import bandcampIcon from '../assets/providers/bandcamp.svg'
import discogsIcon from '../assets/providers/discogs.svg'
import appleMusicIcon from '../assets/providers/apple-music.svg'
import tidalIcon from '../assets/providers/tidal.svg'
import qobuzIcon from '../assets/providers/qobuz.svg'

const ICONS: Record<string, string> = {
  musicbrainz: musicBrainzIcon,
  deezer: deezerIcon,
  bandcamp: bandcampIcon,
  discogs: discogsIcon,
  applemusic: appleMusicIcon,
  tidal: tidalIcon,
  qobuz: qobuzIcon
}

function key(name: string): string {
  return name.trim().toLowerCase().replace(/[^a-z0-9]/g, '')
}

export function hasProviderIcon(name: string): boolean {
  return key(name) in ICONS
}

export function ProviderIcon(props: {
  provider: string
  size?: number
  class?: string
  alt?: string
}): JSX.Element {
  const src = () => ICONS[key(props.provider)]
  const size = () => props.size ?? 16
  return (
    <Show when={src()}>
      {(icon) => (
        <img
          class={['inline-block shrink-0 rounded-[3px] object-cover align-middle', props.class]}
          src={icon()}
          width={size()}
          height={size()}
          alt={props.alt ?? props.provider}
          draggable={false}
        />
      )}
    </Show>
  )
}
