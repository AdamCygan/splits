import { pad2 as pad } from '#/shared/domain/text'
import { createLocalStore } from './local-store'

/**
 * Format godziny: automatycznie z języka (EN 12h, PL 24h), albo na stałe 24h lub 12h.
 * Preferencja tej przeglądarki (localStorage), jak motyw: nie wymaga zmian na serwerze.
 */
export enum ClockPref {
  Auto = 'auto',
  H24 = 'h24',
  H12 = 'h12',
}
export const clockPrefs: readonly ClockPref[] = [
  ClockPref.Auto,
  ClockPref.H24,
  ClockPref.H12,
]

const store = createLocalStore<ClockPref>({
  key: 'ph-clock',
  values: clockPrefs,
  fallback: ClockPref.Auto,
})

export const readClock = store.read
export const setClock = store.set
export const useClockPref = store.use

export interface Uses12hProps {
  tag: string
  preference?: ClockPref
}

/** Czy pokazywać 12-godzinny zegar (AM/PM) dla danego języka. */
export function uses12h(props: Uses12hProps) {
  const { tag, preference = readClock() } = props

  const isExplicit = preference !== ClockPref.Auto
  if (isExplicit) {
    return preference === ClockPref.H12
  }

  return (
    new Intl.DateTimeFormat(tag, { hour: 'numeric' }).resolvedOptions()
      .hourCycle === 'h12'
  )
}

export interface HourOptionsProps {
  tag: string
}

/** Opcje Intl dla godziny zgodne z preferencją. */
export function hourOptions(
  props: HourOptionsProps,
): Intl.DateTimeFormatOptions {
  const { tag } = props

  const isTwelveHour = uses12h({ tag })

  const options: Intl.DateTimeFormatOptions = isTwelveHour
    ? { hour: 'numeric', minute: '2-digit', hourCycle: 'h12' }
    : { hour: 'numeric', minute: '2-digit', hourCycle: 'h23' }

  return options
}

export interface ClockTimeProps {
  tag: string
  time: string
}

/** Godzina "HH:MM" w formacie użytkownika (12h/24h wg preferencji, domyślnie z języka). */
export const clockTime = (props: ClockTimeProps) => {
  const { tag, time } = props

  return new Intl.DateTimeFormat(tag, {
    ...hourOptions({ tag }),
    timeZone: 'UTC',
  }).format(new Date(`1970-01-01T${time}:00Z`))
}

export interface DisplayTimeProps {
  value: string
  twelve: boolean
}

/** "HH:MM" (24h) do wyświetlenia w polu: "14:30" albo "2:30 PM". */
export function displayTime(props: DisplayTimeProps) {
  const { value, twelve } = props

  const match = /^(\d{2}):(\d{2})$/.exec(value)
  if (!match) {
    return value
  }

  const hours = Number(match[1])
  if (!twelve) {
    return value
  }

  const isNoonOrMidnight = hours % 12 === 0

  const hour = isNoonOrMidnight ? 12 : hours % 12
  const isMorning = hours < 12

  const meridiem = isMorning ? 'AM' : 'PM'

  return `${hour}:${match[2]} ${meridiem}`
}

export interface ParseTimeProps {
  raw: string
}

/**
 * Wpisany tekst do "HH:MM" (24h) albo null. Rozumie: 9, 930, 0930, 9:30, 9.30, 14:05,
 * 2:30pm, 2 PM, 12am. Bez AM/PM godzina jest w zapisie 24h (14:30), bez zgadywania.
 */
export function parseTime(props: ParseTimeProps): string | null {
  const { raw } = props

  const text = raw.trim().toLowerCase().replace(/\s+/g, '')
  if (!text) {
    return null
  }

  const match = /^(\d{1,2})(?:[:.h]?(\d{2}))?(a|am|p|pm)?$/.exec(text)
  if (!match) {
    return null
  }

  let hours = Number(match[1])
  const noMatch = match[2] === undefined

  const min = noMatch ? 0 : Number(match[2])
  const suffix = match[3]
  const isInvalidMinutes = min > 59
  if (isInvalidMinutes) {
    return null
  }

  if (suffix) {
    const isInvalidTwelveHour = hours < 1 || hours > 12
    if (isInvalidTwelveHour) {
      return null
    }

    const isMorning = suffix.startsWith('a')
    if (isMorning) {
      const isNoon = hours === 12

      hours = isNoon ? 0 : hours
    } else {
      const isNoon = hours === 12

      hours = isNoon ? 12 : hours + 12
    }
  }

  const isInvalidHour = hours > 23
  if (isInvalidHour) {
    return null
  }

  return `${pad({ count: hours })}:${pad({ count: min })}`
}
