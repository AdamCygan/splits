import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { entriesApi } from '../data/client/api'
import type { TimeEntry } from '#/features/time-entries/data/dto'
import { extractTaskKey } from '#/features/task-types/domain/rules'
import { dayTaskGroups } from '#/features/tasks/domain/task-groups'
import type { DayTaskGroup } from '#/features/tasks/domain/task-groups'
import { projectsQuery } from '#/features/projects/data/client/queries'
import { taskTypesQuery } from '#/features/task-types/data/client/queries'
import { useDataMutation } from '#/shared/data/mutations'
import { useMessages } from '#/i18n/context'
import { entriesMessages } from '#/i18n/messages/entries'
import { useUpdateNote } from './use-update-note'
import { usePauseTimer, useResumeTask, useStopTimer } from './use-timer'
import {
  WorkKind,
  FieldRequirement,
} from '#/features/task-types/domain/work-types'
import { entryKeys } from '#/features/time-entries/data/client/query-keys'

/** Okno otwierane z listy dnia. */
export enum EntryDialogKind {
  Edit = 'edit',
  Duplicate = 'duplicate',
  Extend = 'extend',
  Summary = 'summary',
  Delete = 'delete',
  DeleteTask = 'deleteTask',
}

export interface EditEntryDialog {
  kind: EntryDialogKind.Edit
  entry: TimeEntry
  notes: boolean
}

export interface DuplicateEntryDialog {
  kind: EntryDialogKind.Duplicate
  entry: TimeEntry
}

export interface ExtendEntryDialog {
  kind: EntryDialogKind.Extend
  entry: TimeEntry
}

export interface SummaryEntryDialog {
  kind: EntryDialogKind.Summary
  entry: TimeEntry
}

export interface DeleteEntryDialog {
  kind: EntryDialogKind.Delete
  entry: TimeEntry
}

export interface DeleteTaskDialog {
  kind: EntryDialogKind.DeleteTask
  group: DayTaskGroup
}

/** Okno otwarte z listy dnia (jedno naraz). */
export type EntryListDialog =
  | EditEntryDialog
  | DuplicateEntryDialog
  | ExtendEntryDialog
  | SummaryEntryDialog
  | DeleteEntryDialog
  | DeleteTaskDialog

export interface EntryListViewModelProps {
  entries: ReadonlyArray<TimeEntry>
}

/**
 * ViewModel listy wpisów dnia: zadania z sesjami (domain/task-groups), ich typ, projekt
 * i numer ticketu, okna (edycja, kopia, przedłużenie, podsumowanie, usuwanie) oraz akcje
 * timera. Widoki kart i sesji tylko wywołują `open(...)` i akcje.
 */
export function useEntryListViewModel(props: EntryListViewModelProps) {
  const { entries } = props

  const messages = useMessages({ dictionary: entriesMessages })
  const types = useQuery(taskTypesQuery).data ?? []
  const projects = useQuery(projectsQuery).data ?? []
  const [dialog, setDialog] = useState<EntryListDialog | null>(null)
  const close = () => setDialog(null)

  const remove = useDataMutation({
    callback: (id: string) => entriesApi.remove(id),
    options: {
      invalidate: [entryKeys.all],
      success: messages.list.deleted,
      onSuccess: close,
    },
  })
  const updateNote = useUpdateNote()
  const stop = useStopTimer()
  const pause = usePauseTimer()
  const resume = useResumeTask()

  const typeOf = (id: string) => types.find((type) => type.id === id)
  const tasks = dayTaskGroups({ entries }).map((group) => {
    const type = typeOf(group.latest.taskTypeId)

    const projectValue = projects.find(
      (project) => project.id === group.latest.projectId,
    )
    const taskKey = group.latest.link
      ? extractTaskKey({ url: group.latest.link })
      : null
    const isMeeting = type?.kind === WorkKind.Meeting
    const canNote = type?.descriptionRequirement !== FieldRequirement.Hidden

    return {
      ...group,
      type,
      project: projectValue,
      taskKey,
      isMeeting,
      canNote,
    }
  })

  const timerBusy = stop.isPending || pause.isPending || resume.isPending
  const pauseValue = (entry: TimeEntry) => pause.mutate(entry.id)
  const stopValue = (entry: TimeEntry) => stop.mutate(entry.id)
  const resumeValue = (entry: TimeEntry) => resume.mutate(entry.id)
  const removeEntry = (entry: TimeEntry) => remove.mutate(entry.id)
  const saveNote = (entry: TimeEntry, note: string) =>
    updateNote.mutateAsync({ id: entry.id, note })

  return {
    tasks,
    dialog,
    open: setDialog,
    close,
    typeOf,
    timerBusy,
    removing: remove.isPending,
    pause: pauseValue,
    stop: stopValue,
    resume: resumeValue,
    removeEntry,
    saveNote,
  }
}

export type EntryListViewModel = ReturnType<typeof useEntryListViewModel>
export type DayTask = EntryListViewModel['tasks'][number]
