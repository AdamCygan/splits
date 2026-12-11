import { useApplyMutation } from '#/features/workspaces/controllers/use-apply-mutation'
import { useFormat, useMessages } from '#/i18n/context'
import { daysOffMessages } from '#/i18n/messages/days-off'
import { daysOffApi } from '../data/client/api'
import type { DayOff, DayOffInput } from '../data/dto'
import { ApplyKind } from '#/features/workspaces/domain/workspaces'
import { dayOffKeys } from '#/features/days-off/data/client/query-keys'

export interface DateRange {
  from: string
  to: string
}

export interface SaveDaysOffOptions {
  /** Edytowany zakres: najpierw go usuwamy, potem zapisujemy nowy. */
  replacing?: DateRange
  onSaved: () => void
}

/** Zapis dni wolnych (nowy zakres albo zmiana istniejącego), z komunikatem o liczbie dni. */
export function useSaveDaysOff(props: SaveDaysOffOptions) {
  const { replacing, onSaved } = props

  const messages = useMessages({ dictionary: daysOffMessages })
  const format = useFormat()

  return useApplyMutation({
    kind: ApplyKind.DaysOff,
    callback: async (input: DayOffInput, apply) => {
      if (replacing) {
        const removed = await daysOffApi.remove(
          replacing.from,
          replacing.to,
          apply,
        )
        if (!removed.ok) {
          return removed
        }
      }

      return daysOffApi.set(input, apply)
    },
    options: {
      invalidate: [dayOffKeys.all],
      success: (saved: Array<DayOff>) => {
        const noSaved = saved.length === 0

        const successMessage = noSaved
          ? messages.dialog.none
          : format.plural(messages.dialog.saved, saved.length)

        return successMessage
      },
      onSuccess: onSaved,
    },
  })
}

export interface RemoveDaysOffOptions {
  success: string
  onRemoved?: () => void
}

/** Usunięcie dni wolnych z zakresu (jeden dzień albo cały urlop). */
export function useRemoveDaysOff(props: RemoveDaysOffOptions) {
  const { success, onRemoved } = props

  return useApplyMutation({
    kind: ApplyKind.DaysOff,
    callback: (range: DateRange, apply) =>
      daysOffApi.remove(range.from, range.to, apply),
    options: { invalidate: [dayOffKeys.all], success, onSuccess: onRemoved },
  })
}
