import { entriesApi } from '../data/client/api'
import type { TaskRef, TimeEntry } from '#/features/time-entries/data/dto'
import { useMessages } from '#/i18n/context'
import { fmt } from '#/i18n/format'
import { entriesMessages } from '#/i18n/messages/entries'
import { useDataMutation } from '#/shared/data/mutations'
import { entryKeys } from '#/features/time-entries/data/client/query-keys'

export interface RefOfProps {
  timeEntry: TimeEntry
}

export const refOf = (props: RefOfProps): TaskRef => {
  const { timeEntry } = props

  return {
    title: timeEntry.title,
    link: timeEntry.link,
    taskTypeId: timeEntry.taskTypeId,
  }
}

export interface FinishTaskInput {
  ref: TaskRef
  finished: boolean
}

/** Zakończone / z powrotem w toku: wszystkie sesje zadania naraz. */
export function useFinishTask() {
  const messages = useMessages({ dictionary: entriesMessages }).unfinished

  return useDataMutation({
    callback: (props: FinishTaskInput) => {
      const { ref, finished } = props

      return entriesApi.finishTask(ref, finished)
    },
    options: {
      invalidate: [entryKeys.all],
      success: (_unused, { ref, finished }) => {
        const toastTemplate = finished ? messages.finished : messages.reopened

        return fmt({
          template: toastTemplate,
          variables: {
            name: ref.title,
          },
        })
      },
    },
  })
}
