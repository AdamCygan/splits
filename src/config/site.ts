import { environment } from '#/lib/env'

/**
 * Stałe dane produktu. Teksty zależne od języka (tytuł, opis) są w i18n/messages/common.ts.
 * "Timeblame" = `git blame` dla czasu: pokazuje, co naprawdę zjadło sprint (spotkania,
 * code review, hotfixy), i ile godzin kosztuje każdy story point.
 * Przed startem sprawdź dostępność domeny i znaku towarowego (EUIPO, UPRP).
 * Adres produkcyjny ustawiasz przez VITE_APP_URL — od niego zależą canonical, sitemap i Open Graph.
 */
export const site = {
  name: 'Timeblame',
  url: environment.VITE_APP_URL,
  ogImage: '/og.png',
  ogImagePl: '/og-pl.png',
  themeColor: '#14162b',
  supportEmail: 'support@timeblame.com',
} as const

export interface AbsoluteUrlProps {
  path: string
}

export const absoluteUrl = (props: AbsoluteUrlProps) => {
  const { path } = props

  return new URL(path, `${site.url}/`).toString()
}
