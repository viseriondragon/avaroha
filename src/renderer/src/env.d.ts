import type { AvarohaAPI } from '../../preload/index'

declare global {
  interface Window {
    avaroha: AvarohaAPI
  }
}

export {}
