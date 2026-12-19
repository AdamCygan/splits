import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { breaksQuery } from '#/features/breaks/data/client/queries'
import { settingsQuery } from '#/features/settings/data/client/queries'
import { entriesQuery } from '#/features/time-entries/data/client/queries'
import { useMessages } from '#/i18n/context'
import { workTimeMessages } from '#/i18n/messages/work-time'
import { useDataMutation } from '#/shared/data/mutations'
import { nowTimeIn, todayIn } from '#/shared/domain/dates'
import { toMinutes } from '#/shared/domain/minutes'
import { workSessionsApi } from '../data/client/api'
import {
  runningWorkSessionQuery,
  workSessionsQuery,
} from '../data/client/queries'
import { workSessionKeys } from '../data/client/query-keys'
import type { WorkSessionInput } from '../data/dto'
import { workDay } from '../domain/work-day'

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
  const sessions =
    useQuery({ ...workSessionsQuery({ date }), enabled }).data ?? []
  const running = useQuery({ ...runningWorkSessionQuery, enabled }).data ?? null
  const entries =
    useQuery({ ...entriesQuery({ workDate: date }), enabled }).data ?? []
  const breaks = useQuery({ ...breaksQuery({ date }), enabled }).data ?? []
  const nowMinute = useNowMinute({ timeZone, active: enabled && isToday })
  const now = isToday ? nowMinute : null
  const day = workDay({ sessions, covers: [...entries, ...breaks], now })

  return { enabled, isToday, sessions, running, day }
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
