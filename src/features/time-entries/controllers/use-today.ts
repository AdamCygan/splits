import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { addDays, todayIn } from '#/shared/domain/dates'
import {
  clampWorkDate,
  dayTotals,
  historyStart,
} from '#/features/settings/domain/workday'
import type { TimeEntry } from '#/features/time-entries/data/dto'
import { useCurrentUser } from '#/features/auth/data/client/session'
import { FREE_LIMITS, hasProAccess } from '#/features/billing/domain/plans'
import { settingsQuery } from '#/features/settings/data/client/queries'
import { scaleQuery } from '#/features/story-points/data/client/queries'
import { taskTypesQuery } from '#/features/task-types/data/client/queries'
import { useI18n, useMessages } from '#/i18n/context'
import { entriesMessages } from '#/i18n/messages/entries'
import { entriesQuery } from '../data/client/queries'
import type {
  DraftMode,
  EntryPrefill,
  PrefillRange,
} from '../domain/entry-form'

/** Polecenie z palety (adres ?log=…&mode=… albo ?template=…), wykonywane raz po wejściu. */
export interface TodayRequest {
  log?: string
  mode?: DraftMode
  template?: string
  /** Godziny od–do do wpisania w formularz (luka w czasie pracy z podsumowania dnia). */
  from?: string
  to?: string
}

export interface TodayProps {
  /** Wybrany dzień z adresu (?date=); brak = dziś. */
  date?: string
  onDateChange?: (date: string, today: string) => void
  request?: TodayRequest
  onRequestDone?: () => void
}

export interface NextPrefillProps {
  patch: Omit<EntryPrefill, 'key'>
}

export interface DateTextProps {
  options: Intl.DateTimeFormatOptions
}

/**
 * ViewModel strony Dziś: który dzień (z limitem historii planu Free), nagłówki, liczby
 * dnia, lista wpisów i to, co trafia do formularza (wyszukiwarka, paleta poleceń).
 */
export function useTodayViewModel(props: TodayProps) {
  const { date, onDateChange, request, onRequestDone } = props

  const messages = useMessages({ dictionary: entriesMessages })
  const { tag } = useI18n()
  const settings = useQuery(settingsQuery).data
  const user = useCurrentUser()
  const types = useQuery(taskTypesQuery).data ?? []
  const scale = useQuery(scaleQuery).data ?? []
  const today = todayIn({ timeZone: settings?.timezone })

  // Plan Free: dopisywanie wpisów z ostatnich 30 dni (tyle historii obejmuje Free).
  const limited = !hasProAccess({ user })
  const historyDays = limited ? FREE_LIMITS.historyDays : null

  const minDate = historyStart({
    today,
    historyDays,
  })
  const workDate = clampWorkDate({ date, today, minDate })
  const isToday = workDate === today

  const entries = useQuery(entriesQuery({ workDate }))
  const list: Array<TimeEntry> = entries.data ?? []

  // Zadanie z wyszukiwarki albo z palety do wpisania w formularz.
  const [prefill, setPrefill] = useState<EntryPrefill | null>(null)

  const nextPrefill = (props: NextPrefillProps) => {
    const { patch } = props

    return setPrefill((currentPrefill) => ({
      ...patch,
      key: (currentPrefill?.key ?? 0) + 1,
    }))
  }

  const requestedLog = request?.log
  const requestedMode = request?.mode
  const requestedFrom = request?.from
  const requestedTo = request?.to

  useEffect(() => {
    const hasRange = requestedFrom !== undefined && requestedTo !== undefined
    const hasNoRequest =
      requestedLog === undefined && requestedMode === undefined && !hasRange
    if (hasNoRequest) {
      return
    }

    const range = hasRange
      ? { start: requestedFrom, end: requestedTo }
      : undefined

    nextPrefill({ patch: { title: requestedLog, mode: requestedMode, range } })
    onRequestDone?.()
    // Tylko przy nowym poleceniu z adresu.
  }, [requestedLog, requestedMode, requestedFrom, requestedTo])

  // Nagłówki: „Dziś”, „Wczoraj” albo dzień tygodnia; rok tylko, gdy inny niż bieżący.
  const day = new Date(`${workDate}T00:00:00Z`)
  const sameYear = workDate.slice(0, 4) === today.slice(0, 4)

  const dateText = (props: DateTextProps) => {
    const { options } = props

    const year = sameYear ? undefined : 'numeric'

    return new Intl.DateTimeFormat(tag, {
      ...options,
      year,
      timeZone: 'UTC',
    }).format(day)
  }

  const isYesterday = workDate === addDays({ value: today, days: -1 })

  const heading = isToday
    ? messages.pageTitle
    : isYesterday
      ? messages.day.yesterday
      : new Intl.DateTimeFormat(tag, {
          weekday: 'long',
          timeZone: 'UTC',
        }).format(day)

  const dateLabel = dateText({
    options: { weekday: 'long', month: 'long', day: 'numeric' },
  })
  const shortDate = dateText({ options: { month: 'long', day: 'numeric' } })
  const headingValue = heading.charAt(0).toUpperCase() + heading.slice(1)
  const totals = dayTotals({
    entries: list,
    types,
    targetMinutes: settings?.workdayTargetMinutes ?? 0,
    scale,
  })
  const useTask = (entry: TimeEntry) => nextPrefill({ patch: { entry } })
  /** Luka w czasie pracy → godziny od–do w formularzu wpisu. */
  const fillRange = (range: PrefillRange) => nextPrefill({ patch: { range } })
  const changeDate = (next: string) => onDateChange?.(next, today)

  return {
    t: messages,
    fillRange,
    today,
    workDate,
    isToday,
    limited,
    minDate,
    dateLabel,
    shortDate,
    heading: headingValue,
    totals,
    entries: list,
    entriesPending: entries.isPending,
    prefill,
    templateRequest: request?.template,
    onRequestDone,
    useTask,
    changeDate,
  }
}

export type TodayViewModel = ReturnType<typeof useTodayViewModel>
