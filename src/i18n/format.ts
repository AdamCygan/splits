import { localeTags, Locale } from './config'

/** Długość nazw dni tygodnia (jak opcja weekday w Intl). */
export enum WeekdayStyle {
  Long = 'long',
  Short = 'short',
}

/** Formy liczby mnogiej. Polski potrzebuje few/many ("2 wpisy", "5 wpisów"). */
export interface Plural {
  one: string
  few?: string
  many?: string
  other: string
}

export interface FmtProps {
  template: string
  variables?: Record<string, string | number>
}

/** Podstawia {nazwa} w tekście: fmt('Hi {name}', { name: 'Adam' }). */
export function fmt(props: FmtProps): string {
  const { template, variables = {} } = props

  return template.replace(/\{(\w+)\}/g, (match, key: string) => {
    const hasKey = key in variables

    const replacement = hasKey ? String(variables[key]) : match

    return replacement
  })
}

const pluralRules = new Map<Locale, Intl.PluralRules>()

export interface PluralProps {
  locale: Locale
  forms: Plural
  count: number
  variables?: Record<string, string | number>
}

export function plural(props: PluralProps) {
  const { locale, forms, count, variables = {} } = props

  let rules = pluralRules.get(locale)
  if (!rules) {
    rules = new Intl.PluralRules(localeTags[locale])
    pluralRules.set(locale, rules)
  }

  const category = rules.select(count)
  const template =
    (category === 'one' && forms.one) ||
    (category === 'few' && forms.few) ||
    (category === 'many' && forms.many) ||
    forms.other

  return fmt({
    template,
    variables: { n: formatNumber({ locale, value: count }), ...variables },
  })
}

export interface FormatNumberProps {
  locale: Locale
  value: number
  maxFractionDigits?: number
}

export function formatNumber(props: FormatNumberProps) {
  const { locale, value, maxFractionDigits = 1 } = props

  return value.toLocaleString(localeTags[locale], {
    maximumFractionDigits: maxFractionDigits,
  })
}

export interface FormatMinutesProps {
  locale: Locale
  total: number
}

/** Czas trwania: EN "2h 10m", PL "2 h 10 min". */
export function formatMinutes(props: FormatMinutesProps): string {
  const { locale, total } = props

  const rounded = Math.round(total)
  const hours = Math.floor(rounded / 60)
  const minutes = rounded % 60
  const isPolish = locale === Locale.Pl
  if (isPolish) {
    const isUnderHour = hours === 0
    if (isUnderHour) {
      return `${minutes} min`
    }

    const noMinutes = minutes === 0

    const longDuration = noMinutes ? `${hours} h` : `${hours} h ${minutes} min`

    return longDuration
  }

  const isUnderHour = hours === 0
  if (isUnderHour) {
    return `${minutes}m`
  }

  const isWholeHour = minutes === 0

  const shortDuration = isWholeHour ? `${hours}h` : `${hours}h ${minutes}m`

  return shortDuration
}

export interface FormatSpProps {
  locale: Locale
  points: number
}

export function formatSp(props: FormatSpProps) {
  const { locale, points } = props

  return `${formatNumber({ locale, value: points })} SP`
}

export interface FormatDateProps {
  locale: Locale
  date: Date | string
  options?: Intl.DateTimeFormatOptions
}

export function formatDate(props: FormatDateProps) {
  const {
    locale,
    date,
    options = {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    },
  } = props

  const isDateString = typeof date === 'string'

  const value = isDateString ? new Date(`${date}T00:00:00`) : date

  return value.toLocaleDateString(localeTags[locale], options)
}

export interface FormatDateRangeProps {
  locale: Locale
  from: string
  to: string
}

export function formatDateRange(props: FormatDateRangeProps) {
  const { locale, from, to } = props

  const formatter = new Intl.DateTimeFormat(localeTags[locale], {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })

  // Node i przeglądarka mają różne wersje ICU: jedna wstawia wąskie spacje (U+2009/U+202F)
  // wokół „–”, druga zwykłe. Normalizujemy, żeby HTML z SSR zgadzał się z hydracją.
  return formatter
    .formatRange(new Date(`${from}T00:00:00Z`), new Date(`${to}T00:00:00Z`))
    .replace(/[\u2009\u202f\u00a0]/g, ' ')
}

export interface WeekdayNamesProps {
  locale: Locale
  style?: WeekdayStyle.Long | WeekdayStyle.Short
}

/** Nazwy dni tygodnia w kolejności .NET DayOfWeek (0 = niedziela). */
export function weekdayNames(props: WeekdayNamesProps) {
  const { locale, style = WeekdayStyle.Long } = props

  const formatter = new Intl.DateTimeFormat(localeTags[locale], {
    weekday: style,
    timeZone: 'UTC',
  })

  // 2023-01-01 to niedziela
  return Array.from({ length: 7 }, (_unused, index) =>
    formatter.format(new Date(Date.UTC(2023, 0, 1 + index))),
  )
}

export interface FormatMoneyProps {
  tag: string
  minorUnits: number
  currency: string
}

/**
 * Kwota z najmniejszej jednostki waluty (centy, grosze; tak podaje ją Stripe) w formacie
 * języka: „$49.00”, „199,00 zł”. Waluty bez części ułamkowej (np. JPY) liczą się 1:1.
 */
export function formatMoney(props: FormatMoneyProps) {
  const { tag, minorUnits, currency } = props

  const formatter = new Intl.NumberFormat(tag, {
    style: 'currency',
    currency: currency.toUpperCase(),
  })
  const digits = formatter.resolvedOptions().maximumFractionDigits ?? 2

  return formatter.format(minorUnits / 10 ** digits)
}
