import { createContext, useCallback, useContext, useMemo } from 'react'
import { useRouter } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { fromMinutes } from '#/features/time-entries/domain/entries'
import { clockTime, useClockPref } from '#/lib/clock'
import { localeTags } from './config'
import {
  fmt,
  formatDate,
  formatMinutes,
  formatMoney,
  formatNumber,
  formatSp,
  plural,
} from './format'
import { persistLocale } from './locale'
import type { Locale } from './config'
import type { Plural } from './format'

interface I18nValue {
  locale: Locale
  /** BCP 47, np. "en-US" — do Intl i atrybutu lang. */
  tag: string
  setLocale: (locale: Locale) => Promise<void>
}

const I18nContext = createContext<I18nValue | null>(null)

export interface I18nProviderProps {
  locale: Locale
  children: ReactNode
}

export function I18nProvider(props: I18nProviderProps) {
  const { locale, children } = props

  const router = useRouter()
  const setLocale = useCallback(
    async (next: Locale) => {
      persistLocale({ locale: next })
      document.documentElement.lang = next
      // Ponowne uruchomienie loaderów: root odczyta nowy język z ciasteczka.
      await router.invalidate()
    },
    [router],
  )
  const value = useMemo(
    () => ({ locale, tag: localeTags[locale], setLocale }),
    [locale, setLocale],
  )

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n() {
  const context = useContext(I18nContext)
  if (!context) {
    throw new Error('useI18n must be used inside <I18nProvider>.')
  }

  return context
}

export interface MessagesProps<T> {
  dictionary: Record<Locale, T>
}

/**
 * Słownik danego obszaru w bieżącym języku. Każdy obszar ma osobny moduł { en, pl },
 * więc tłumaczenia ładują się razem z kodem strony, która ich używa.
 */
export function useMessages<T>(props: MessagesProps<T>): T {
  const { dictionary } = props

  return dictionary[useI18n().locale]
}

/** Teksty różnicy wobec planu; `{time}` zastępuje czas. */
export interface DeltaMessages {
  over: string
  under: string
  exact: string
}

export interface DayFormatOptions {
  year?: boolean
}

/** Gotowe formatery związane z bieżącym językiem. */
export function useFormat() {
  const { locale, tag } = useI18n()
  // Zmiana 12h/24h w ustawieniach od razu przelicza godziny na stronie.
  const clock = useClockPref()

  return useMemo(() => {
    const time = (value: string | number) => {
      const isValueNumber = typeof value === 'number'

      const clockValue = isValueNumber ? fromMinutes({ minutes: value }) : value

      return clockTime({
        tag,
        time: clockValue,
      })
    }

    const timeRange = (start: string | number, end: string | number) =>
      `${time(start)}–${time(end)}`

    const session = (
      start: string | null,
      end: string | null,
      minutes: number,
    ) => {
      const hasStartAndHasEnd = start && end

      const sessionText = hasStartAndHasEnd
        ? `${time(start)}–${time(end)}, ${formatMinutes({ locale, total: minutes })}`
        : formatMinutes({ locale, total: minutes })

      return sessionText
    }

    const delta = (diff: number, forms: DeltaMessages) => {
      const hasDiff = diff > 0
      const isUnder = diff < 0

      const deltaText = hasDiff
        ? fmt({
            template: forms.over,
            variables: { time: formatMinutes({ locale, total: diff }) },
          })
        : isUnder
          ? fmt({
              template: forms.under,
              variables: { time: formatMinutes({ locale, total: -diff }) },
            })
          : forms.exact

      return deltaText
    }

    const money = (minorUnits: number, currency: string) =>
      formatMoney({ tag, minorUnits, currency })
    const minutesValue = (total: number) => formatMinutes({ locale, total })
    const storyPoints = (points: number) => formatSp({ locale, points })
    const number = (value: number, digits = 1) =>
      formatNumber({ locale, value, maxFractionDigits: digits })

    const day = (date: string, options: DayFormatOptions = {}) => {
      const optionalYear: Intl.DateTimeFormatOptions = options.year
        ? { year: 'numeric' }
        : {}

      return formatDate({
        locale,
        date,
        options: {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          ...optionalYear,
        },
      })
    }

    const pluralValue = (
      forms: Plural,
      count: number,
      variables?: Record<string, string | number>,
    ) => plural({ locale, forms, count, variables })

    return {
      /** Godzina w formacie użytkownika: "HH:MM" albo minuty od północy. */
      time,
      /** Przedział godzin: „9:00–10:30”. */
      timeRange,
      /** Godziny sesji z czasem („9:00–10:30, 1 h 30 min”) albo sam czas, gdy bez godzin. */
      session,
      /** Różnica czasu wobec planu: „+30 min ponad”, „15 min mniej”, „dokładnie”. */
      delta,
      /** Kwota w najmniejszej jednostce waluty (np. centy ze Stripe). */
      money,
      minutes: minutesValue,
      sp: storyPoints,
      number,
      /** Krótki dzień: „czw., 26 lis” (z rokiem: „czw., 26 lis 2026”). */
      day,
      plural: pluralValue,
    }
    // `clock` w zależnościach: ta sama funkcja daje inny wynik po zmianie 12h/24h.
  }, [locale, tag, clock])
}

export type Dictionary<T> = Record<Locale, T>
