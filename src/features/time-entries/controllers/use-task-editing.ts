import { useFormat, useMessages } from '#/i18n/context'
import { fmt } from '#/i18n/format'
import { entriesMessages } from '#/i18n/messages/entries'
import { useDataMutation } from '#/shared/data/mutations'
import { entriesApi } from '../data/client/api'
import type {
  TaskRef,
  TaskUpdateInput,
  TimeEntry,
  TimeEntryInput,
} from '../data/dto'
import { entryKeys } from '#/features/time-entries/data/client/query-keys'

export interface UpdateTaskOptions {
  task: TaskRef
  onSaved: (entries: Array<TimeEntry>) => void
}

/** Zmiana tytułu, linku, projektu i SP we wszystkich sesjach zadania. */
export function useUpdateTask(props: UpdateTaskOptions) {
  const { task, onSaved } = props

  const messages = useMessages({ dictionary: entriesMessages }).task

  return useDataMutation({
    callback: (input: TaskUpdateInput) => entriesApi.updateTask(task, input),
    options: {
      invalidate: [entryKeys.all],
      success: messages.saved,
      onSuccess: onSaved,
    },
  })
}

export interface RemoveSessionProps {
  onRemoved: () => void
}

/** Usunięcie jednej sesji zadania. */
export function useRemoveSession(props: RemoveSessionProps) {
  const { onRemoved } = props

  const messages = useMessages({ dictionary: entriesMessages }).task

  return useDataMutation({
    callback: (id: string) => entriesApi.remove(id),
    options: {
      invalidate: [entryKeys.all],
      success: messages.deleted,
      onSuccess: onRemoved,
    },
  })
}

export interface SaveExtensionOptions {
  entryId: string
  onSaved: () => void
}

/** Zapis dodatkowego czasu (spotkanie przeciągnęło się) albo jego usunięcie. */
export function useSaveExtension(props: SaveExtensionOptions) {
  const { entryId, onSaved } = props

  const messages = useMessages({ dictionary: entriesMessages })
  const format = useFormat()

  return useDataMutation({
    callback: (input: TimeEntryInput) => entriesApi.update(entryId, input),
    options: {
      invalidate: [entryKeys.all],
      success: (saved) => {
        const extensionMinutes = saved.extensionMinutes
        const noExtensionMinutes = extensionMinutes === null

        const successMessage = noExtensionMinutes
          ? messages.extension.removed
          : fmt({
              template: messages.extension.saved,
              variables: {
                time: format.minutes(extensionMinutes),
                name: saved.title,
              },
            })

        return successMessage
      },
      onSuccess: onSaved,
    },
  })
}
