/** Operacje na datach dziennych 'YYYY-MM-DD' w UTC — bez przesunięć stref czasowych. */

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export interface ParseDateProps {
  value: string
}

export function parseDate(props: ParseDateProps): Date {
  const { value } = props

  const [year, month, day] = value.split('-').map(Number)

  return new Date(Date.UTC(year!, month! - 1, day))
}

export interface ToIsoDateProps {
  date: Date
}

export function toIsoDate(props: ToIsoDateProps): string {
  const { date } = props

  return date.toISOString().slice(0, 10)
}

export interface AddDaysProps {
  value: string
  days: number
}

export function addDays(props: AddDaysProps): string {
  const { value, days } = props

  const date = parseDate({ value })

  date.setUTCDate(date.getUTCDate() + days)

  return toIsoDate({ date })
}

export interface DiffDaysProps {
  from: string
  to: string
}

export function diffDays(props: DiffDaysProps): number {
  const { from, to } = props

  return Math.round(
    (parseDate({ value: to }).getTime() -
      parseDate({ value: from }).getTime()) /
      86_400_000,
  )
}

export interface IsValidDateProps {
  value: string
}

export function isValidDate(props: IsValidDateProps): boolean {
  const { value } = props

  const isMalformed = !DATE_RE.test(value)
  if (isMalformed) {
    return false
  }

  return toIsoDate({ date: parseDate({ value }) }) === value
}

export interface TodayInProps {
  timeZone?: string
  at?: Date
}

/** Dzisiejsza data w podanej strefie (domyślnie strefa przeglądarki). */
export function todayIn(props: TodayInProps = {}): string {
  const { timeZone, at = new Date() } = props

  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(at)

  return parts
}

export interface NowTimeInProps {
  timeZone?: string
  at?: Date
}

/** Bieżąca godzina 'HH:MM' w strefie użytkownika. */
export function nowTimeIn(props: NowTimeInProps = {}): string {
  const { timeZone, at = new Date() } = props

  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(at)
}

export interface WeekdayProps {
  value: string
}

/** Dzień tygodnia 0–6 (0 = niedziela) dla daty 'YYYY-MM-DD'. */
export function weekday(props: WeekdayProps): number {
  const { value } = props

  return parseDate({ value }).getUTCDay()
}

export interface StartOfWeekProps {
  value: string
  weekStartsOn: number
}

/** Najbliższy dzień tygodnia `day` w dniu `value` lub wcześniej. */
export function startOfWeek(props: StartOfWeekProps): string {
  const { value, weekStartsOn } = props

  const diff = (weekday({ value }) - weekStartsOn + 7) % 7

  return addDays({ value, days: -diff })
}
