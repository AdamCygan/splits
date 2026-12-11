import { useQuery } from '@tanstack/react-query'
import { breaksApi } from '#/features/breaks/data/client/api'
import type { WorkBreak, WorkBreakInput } from '#/features/breaks/data/dto'
import {
  breaksQuery,
  runningBreakQuery,
} from '#/features/breaks/data/client/queries'
import { settingsQuery } from '#/features/settings/data/client/queries'
import { useFormat, useMessages } from '#/i18n/context'
import { fmt } from '#/i18n/format'
import { entriesMessages } from '#/i18n/messages/entries'
import { useDataMutation } from '#/shared/data/mutations'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { breakKeys } from '#/features/breaks/data/client/query-keys'
import { entryKeys } from '#/features/time-entries/data/client/query-keys'

interface BreakSecondsProps {
  running: WorkBreak | null | undefined
}

/** Sekundy trwającej przerwy, odświeżane co sekundę. */
function useBreakSeconds(props: BreakSecondsProps) {
  const { running } = props

  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!running) {
      return
    }

    const id = window.setInterval(() => setNow(Date.now()), 1000)

    return () => window.clearInterval(id)
  }, [running])

  if (!running?.startedAt) {
    return 0
  }

  return Math.max(0, Math.floor((now - Date.parse(running.startedAt)) / 1000))
}

export interface BreakDayProps {
  date: string
}

/** Przerwy z dnia: wykorzystane minuty (z trwającą), limit z ustawień i trwająca przerwa. */
export function useBreakDay(props: BreakDayProps) {
  const { date } = props

  const list = useQuery(breaksQuery({ date })).data ?? []
  const running = useQuery(runningBreakQuery).data ?? null
  const limit = useQuery(settingsQuery).data?.breakMinutes ?? 30
  const seconds = useBreakSeconds({ running })
  const finished = list
    .filter((workBreak) => !workBreak.running)
    .reduce((sum, workBreak) => sum + workBreak.durationMinutes, 0)
  const isRunningOnDate = running && running.workDate === date

  const live = isRunningOnDate ? Math.floor(seconds / 60) : 0

  const used = finished + live

  return { list, running, limit, used, seconds }
}

export function useStartBreak() {
  const messages = useMessages({ dictionary: entriesMessages }).breaks

  return useDataMutation({
    callback: () => breaksApi.start(),
    options: {
      invalidate: [breakKeys.all, entryKeys.all],
      success: (result) => {
        const successMessage = result.paused
          ? fmt({
              template: messages.startedPaused,
              variables: { name: result.paused.title },
            })
          : messages.started

        return successMessage
      },
    },
  })
}

interface EndBreakInput {
  id: string
  /** Po przerwie wznowić wstrzymane zadanie. */
  resume: boolean
}

export function useEndBreak() {
  const messages = useMessages({ dictionary: entriesMessages })
  const format = useFormat()

  return useDataMutation({
    callback: (props: EndBreakInput) => {
      const { id, resume } = props

      return breaksApi.end(id, resume)
    },
    options: {
      invalidate: [breakKeys.all, entryKeys.all],
      success: (result) =>
        fmt({
          template: messages.breaks.ended,
          variables: {
            time: format.minutes(result.break.durationMinutes),
          },
        }),
      onSuccess: (result) => {
        if (result.resumed) {
          toast(
            fmt({
              template: messages.timer.resumed,
              variables: { name: result.resumed.title },
            }),
          )
        }
      },
    },
  })
}

interface BreakUpdate {
  id: string
  input: WorkBreakInput
}

export interface BreakListActionsOptions {
  /** Po dodaniu albo poprawce przerwy (czyszczenie formularza). */
  onAdded: () => void
}

/** Ręczne dodanie, poprawka i usunięcie przerwy z listy dnia. */
export function useBreakListActions(props: BreakListActionsOptions) {
  const { onAdded } = props

  const messages = useMessages({ dictionary: entriesMessages }).breaks
  const format = useFormat()
  const add = useDataMutation({
    callback: (input: WorkBreakInput) => breaksApi.add(input),
    options: {
      invalidate: [breakKeys.all],
      success: (added) =>
        fmt({
          template: messages.added,
          variables: { time: format.minutes(added.durationMinutes) },
        }),
      onSuccess: onAdded,
    },
  })
  const update = useDataMutation({
    callback: (props: BreakUpdate) => {
      const { id, input } = props

      return breaksApi.update(id, input)
    },
    options: {
      invalidate: [breakKeys.all],
      success: (updated) =>
        fmt({
          template: messages.updated,
          variables: {
            time: format.minutes(updated.durationMinutes),
          },
        }),
      onSuccess: onAdded,
    },
  })
  const remove = useDataMutation({
    callback: (id: string) => breaksApi.remove(id),
    options: {
      invalidate: [breakKeys.all],
      success: messages.removed,
    },
  })

  return { add, update, remove }
}
