import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { breaksQuery } from '#/features/breaks/data/client/queries'
import { settingsQuery } from '#/features/settings/data/client/queries'
import { entriesQuery } from '#/features/time-entries/data/client/queries'
import { useFormat, useMessages } from '#/i18n/context'
import { fmt } from '#/i18n/format'
import { breaksApi } from '#/features/breaks/data/client/api'
import { breakKeys } from '#/features/breaks/data/client/query-keys'
import { workTimeMessages } from '#/i18n/messages/work-time'
import { useDataMutation } from '#/shared/data/mutations'
import { nowTimeIn, todayIn, weekday } from '#/shared/domain/dates'
import { daysOffQuery } from '#/features/days-off/data/client/queries'
import { fromMinutes, toMinutes } from '#/shared/domain/minutes'
import { workSessionsApi } from '../data/client/api'
import {
  runningWorkSessionQuery,
  workSessionsQuery,
} from '../data/client/queries'
import { workSessionKeys } from '../data/client/query-keys'
import type { WorkSessionInput } from '../data/dto'
import { extendOvertime, plannedDay, workDay } from '../domain/work-day'
import type {
  MinuteSpan,
  OvertimeChange,
  SavedWorkSession,
} from '../domain/work-day'
import { WorkSessionKind } from '../data/dto'

/** Co ile odświeżać „teraz” (trwająca praca i timer rosną na oczach). */
const TICK_MS = 30_000

interface NowMinuteProps {
  timeZone: string | undefined
  active: boolean
}

/** Bieżąca minuta dnia w strefie użytkownika, odświeżana co pół minuty. */
function useNowMinute(props: NowMinuteProps) {
  const { timeZone, active } = props

  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!active) {
      return
    }

    const id = window.setInterval(() => setNow(Date.now()), TICK_MS)

    return () => window.clearInterval(id)
  }, [active])

  const time = nowTimeIn({ timeZone, at: new Date(now) })

  return toMinutes({ time })
}

export interface WorkTimeProps {
  date: string
}

/**
 * ViewModel czasu pracy na ekranie Dziś: czy funkcja jest włączona, trwająca praca,
 * godziny z dnia i policzony dzień (w pracy, przypisane, luki od–do).
 */
export function useWorkTime(props: WorkTimeProps) {
  const { date } = props

  const settings = useQuery(settingsQuery).data
  const enabled = settings?.trackWorkTime ?? false
  const timeZone = settings?.timezone
  const today = todayIn({ timeZone })
  const isToday = date === today
  const isFuture = date > today
  const sessions =
    useQuery({ ...workSessionsQuery({ date }), enabled }).data ?? []
  const daysOff =
    useQuery({ ...daysOffQuery({ from: date, to: date }), enabled }).data ?? []
  const dayOff = daysOff.find((listedDay) => listedDay.date === date) ?? null
  const running = useQuery({ ...runningWorkSessionQuery, enabled }).data ?? null
  const entries =
    useQuery({ ...entriesQuery({ workDate: date }), enabled }).data ?? []
  const breaks = useQuery({ ...breaksQuery({ date }), enabled }).data ?? []
  const nowMinute = useNowMinute({ timeZone, active: enabled && isToday })
  const now = isToday ? nowMinute : null
  const workStart = settings?.workStart ?? null
  const workEnd = settings?.workEnd ?? null
  const hasSchedule = workStart !== null && workEnd !== null
  const schedule = hasSchedule ? { start: workStart, end: workEnd } : null
  const workingDays = settings?.workingDays ?? []
  const isScheduledDay = workingDays.includes(weekday({ value: date }))
  const isWorkingDay = isScheduledDay && dayOff === null
  const plan = plannedDay({ saved: sessions, schedule, isWorkingDay, now })
  const day = workDay({
    sessions: plan.sessions,
    covers: [...entries, ...breaks],
    now,
  })

  return {
    enabled,
    isToday,
    isFuture,
    now,
    sessions,
    running,
    schedule,
    isWorkingDay,
    dayOff,
    plan,
    day,
  }
}

export type WorkTimeViewModel = ReturnType<typeof useWorkTime>

/** „Zacznij pracę” i „Zakończ pracę”. */
export function useWorkClock() {
  const messages = useMessages({ dictionary: workTimeMessages })

  const start = useDataMutation({
    callback: () => workSessionsApi.start(),
    options: { invalidate: [workSessionKeys.all], success: messages.started },
  })
  const end = useDataMutation({
    callback: (id: string) => workSessionsApi.end(id),
    options: { invalidate: [workSessionKeys.all], success: messages.ended },
  })

  return { start, end }
}

export interface WorkSessionUpdate {
  id: string
  input: WorkSessionInput
}

export interface WorkSessionActionsProps {
  /** Po dopisaniu albo zapisie godzin, np. żeby wyczyścić formularz. */
  onSaved: () => void
}

/** Dopisanie, poprawka i usunięcie godzin pracy. */
export function useWorkSessionActions(props: WorkSessionActionsProps) {
  const { onSaved } = props

  const messages = useMessages({ dictionary: workTimeMessages })

  const add = useDataMutation({
    callback: (input: WorkSessionInput) => workSessionsApi.add(input),
    options: {
      invalidate: [workSessionKeys.all],
      success: messages.added,
      onSuccess: onSaved,
    },
  })
  const update = useDataMutation({
    callback: (change: WorkSessionUpdate) => {
      const { id, input } = change

      return workSessionsApi.update(id, input)
    },
    options: {
      invalidate: [workSessionKeys.all],
      success: messages.saved,
      onSuccess: onSaved,
    },
  })
  const remove = useDataMutation({
    callback: (id: string) => workSessionsApi.remove(id),
    options: { invalidate: [workSessionKeys.all], success: messages.removed },
  })

  return { add, update, remove }
}

interface UntilProps {
  until: number
}

export interface OvertimeProps {
  date: string
  saved: ReadonlyArray<SavedWorkSession>
  /** Od tej minuty doliczają się nadgodziny (koniec dnia pracy). */
  from: number | null
}

/** Szybkie nadgodziny: +30 min, +1 h, do teraz (przedłużają nadgodziny zamiast je mnożyć). */
export function useOvertime(props: OvertimeProps) {
  const { date, saved, from } = props

  const messages = useMessages({ dictionary: workTimeMessages })

  const change = useDataMutation({
    callback: (planned: OvertimeChange) => {
      const input = {
        kind: WorkSessionKind.Overtime,
        workDate: date,
        startTime: planned.startTime,
        endTime: planned.endTime,
      }
      const id = planned.id
      const request = id
        ? workSessionsApi.update(id, input)
        : workSessionsApi.add(input)

      return request
    },
    options: {
      invalidate: [workSessionKeys.all],
      success: messages.overtimeAdded,
    },
  })

  const extendUntil = (untilProps: UntilProps) => {
    const { until } = untilProps

    const hasStart = from !== null
    const planned = hasStart ? extendOvertime({ saved, from, until }) : null
    if (planned) {
      change.mutate(planned)
    }
  }

  const addMinutes = (minutes: number) => {
    const hasStart = from !== null
    if (hasStart) {
      extendUntil({ until: from + minutes })
    }
  }

  const untilNow = (now: number) => extendUntil({ until: now })

  return { addMinutes, untilNow, isPending: change.isPending }
}

export interface GapAsBreakProps {
  date: string
}

/** Luka w czasie pracy była przerwą: zapisuje ją jako przerwę od–do jednym kliknięciem. */
export function useGapAsBreak(props: GapAsBreakProps) {
  const { date } = props

  const messages = useMessages({ dictionary: workTimeMessages })
  const format = useFormat()

  const save = useDataMutation({
    callback: (gap: MinuteSpan) =>
      breaksApi.add({
        workDate: date,
        startTime: fromMinutes({ minutes: gap.start }),
        endTime: fromMinutes({ minutes: gap.end }),
        durationMinutes: gap.end - gap.start,
      }),
    options: {
      invalidate: [breakKeys.all],
      success: (added) =>
        fmt({
          template: messages.breakAdded,
          variables: {
            range: format.timeRange(added.startTime ?? '', added.endTime ?? ''),
          },
        }),
    },
  })

  return save
}
