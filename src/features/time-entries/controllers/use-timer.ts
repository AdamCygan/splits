import { entriesApi } from '../data/client/api'
import type { TimeEntry } from '#/features/time-entries/data/dto'
import { elapsedSeconds } from '#/features/time-entries/domain/entries'
import { useFormat, useMessages } from '#/i18n/context'
import { fmt } from '#/i18n/format'
import { entriesMessages } from '#/i18n/messages/entries'
import { useDataMutation } from '#/shared/data/mutations'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { entryKeys } from '#/features/time-entries/data/client/query-keys'

export interface ElapsedProps {
  entry: TimeEntry | null | undefined
}

/** Licznik sekund od startu, odświeżany co sekundę tylko gdy timer działa. */
export function useElapsed(props: ElapsedProps) {
  const { entry } = props

  const [now, setNow] = useState(() => Date.now())
  const active = Boolean(entry?.running)

  useEffect(() => {
    if (!active) {
      return
    }

    const id = window.setInterval(() => setNow(Date.now()), 1000)

    return () => window.clearInterval(id)
  }, [active])

  const elapsed = entry?.running
    ? elapsedSeconds({ startedAt: entry.startedAt, now })
    : 0

  return elapsed
}

/** Zatrzymanie timera z komunikatem o zalogowanym czasie. */
export function useStopTimer() {
  const messages = useMessages({ dictionary: entriesMessages })
  const format = useFormat()

  return useDataMutation({
    callback: (id: string) => entriesApi.stop(id),
    options: {
      invalidate: [entryKeys.all],
      success: (stopped) =>
        fmt({
          template: messages.timer.stopped,
          variables: {
            time: format.minutes(stopped.durationMinutes),
          },
        }),
    },
  })
}

/** Przerwa: sesja się kończy, a zadanie czeka na pasku z przyciskiem „Wznów”. */
export function usePauseTimer() {
  const messages = useMessages({ dictionary: entriesMessages })
  const format = useFormat()

  return useDataMutation({
    callback: (id: string) => entriesApi.pause(id),
    options: {
      invalidate: [entryKeys.all],
      success: (paused) =>
        fmt({
          template: messages.timer.pausedDone,
          variables: {
            name: paused.title,
            time: format.minutes(paused.durationMinutes),
          },
        }),
    },
  })
}

/** Wznowienie zadania (nowy odcinek czasu); działający timer innego zadania zostaje wstrzymany. */
export function useResumeTask() {
  const messages = useMessages({ dictionary: entriesMessages })
  const format = useFormat()

  return useDataMutation({
    callback: (id: string) => entriesApi.resume(id),
    options: {
      invalidate: [entryKeys.all],
      success: (result) =>
        fmt({
          template: messages.timer.resumed,
          variables: { name: result.started.title },
        }),
      onSuccess: (result) => {
        if (result.stopped) {
          toast(
            fmt({
              template: messages.form.previousStopped,
              variables: {
                name: result.stopped.title,
                time: format.minutes(result.stopped.durationMinutes),
              },
            }),
          )
        }
      },
    },
  })
}

/** Zadanie skończone: znika z listy wstrzymanych. */
export function useDismissPaused() {
  const messages = useMessages({ dictionary: entriesMessages })

  return useDataMutation({
    callback: (entry: TimeEntry) => entriesApi.dismiss(entry.id),
    options: {
      invalidate: [entryKeys.all],
      success: (_unused, entry) =>
        fmt({
          template: messages.timer.dismissed,
          variables: { name: entry.title },
        }),
    },
  })
}
