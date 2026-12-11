import { useSyncExternalStore } from 'react'
import { createLocalStore } from './local-store'

/**
 * Motyw panelu: jasny, ciemny albo zgodny z systemem. Wybór żyje w localStorage
 * (to wygoda jednej przeglądarki, nie ustawienie konta). Ciemny motyw dotyczy
 * tylko panelu /app: strona marketingowa jest projektowana na jasnym papierze.
 */
export enum Theme {
  System = 'system',
  Light = 'light',
  Dark = 'dark',
}
export const themes: readonly Theme[] = [Theme.System, Theme.Light, Theme.Dark]

const store = createLocalStore<Theme>({
  key: 'ph-theme',
  values: themes,
  fallback: Theme.System,
})

export const readTheme = store.read

function systemDark() {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  )
}

export interface ResolvedDarkProps {
  theme?: Theme
}

export function resolvedDark(props: ResolvedDarkProps = {}) {
  const { theme = readTheme() } = props

  return theme === Theme.Dark || (theme === Theme.System && systemDark())
}

export interface ApplyThemeProps {
  on?: boolean
}

/** Nakłada klasę .dark na <html>; `on = false` zdejmuje ją (wyjście z panelu). */
export function applyTheme(props: ApplyThemeProps = {}) {
  const { on = true } = props

  const root = document.documentElement
  const dark = on && resolvedDark()

  root.classList.toggle('dark', dark)
  root.style.colorScheme = on ? (dark ? 'dark' : 'light') : ''
}

export interface SetThemeProps {
  theme: Theme
}

export function setTheme(props: SetThemeProps) {
  const { theme } = props

  store.set(theme)
  applyTheme()
}

/** Motyw z localStorage; zmiana motywu systemu przerysowuje i przemalowuje „Jak w systemie”. */
function subscribe(listener: () => void) {
  const off = store.subscribe(listener)
  const media = window.matchMedia('(prefers-color-scheme: dark)')

  const onSystem = () => {
    const followsSystem = readTheme() === Theme.System
    if (followsSystem) {
      applyTheme()
    }

    listener()
  }

  media.addEventListener('change', onSystem)

  return () => {
    off()
    media.removeEventListener('change', onSystem)
  }
}

export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, readTheme, () => Theme.System)
}

/**
 * Skrypt w <head>: ustawia motyw przed pierwszym malowaniem panelu, żeby ciemny
 * motyw nie mignął jasnym ekranem ładowania.
 */
export const themeBootScript = `try{if(location.pathname.indexOf('/app')===0){const t=localStorage.getItem('${store.key}');if(t==='dark'||(t!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches)){document.documentElement.classList.add('dark');document.documentElement.style.colorScheme='dark'}}}catch{}`
