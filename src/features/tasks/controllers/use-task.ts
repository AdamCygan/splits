import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { entriesApi } from '#/features/time-entries/data/client/api'
import type { TaskRef, TimeEntry } from '#/features/time-entries/data/dto'
import { maxEstimate, maxPoints } from '#/features/tasks/domain/summary'
import { taskInsights } from '#/features/tasks/domain/task-insights'
import { projectsQuery } from '#/features/projects/data/client/queries'
import { taskTypesQuery } from '#/features/task-types/data/client/queries'
import {
  taskQueryKey,
  rangeEntriesQuery,
} from '#/features/time-entries/data/client/queries'
import { useResumeTask } from '#/features/time-entries/controllers/use-timer'
import { useFinishTask } from '#/features/time-entries/controllers/use-unfinished'
import { useUpdateNote } from '#/features/time-entries/controllers/use-update-note'
import { unwrap } from '#/lib/api-client'

export interface TaskPageProps {
  task: TaskRef
  /** Po zmianie tytułu albo linku zadanie ma nowy adres strony. */
  onRename: (ref: TaskRef) => void
}

/**
 * ViewModel strony zadania: sesje zadania, wpisy z tych samych dni (do osi i przerw),
 * statystyki z domain/task-insights oraz akcje (zakończ, wznów, podsumowanie, notatki).
 */
export function useTaskViewModel(props: TaskPageProps) {
  const { task, onRename } = props

  const types = useQuery(taskTypesQuery).data ?? []
  const projects = useQuery(projectsQuery).data ?? []
  const sessions = useQuery({
    queryKey: taskQueryKey({ ref: task }),
    queryFn: () => unwrap({ promise: entriesApi.forTask(task) }),
  })
  const list = sessions.data ?? []
  const first = list[0]?.workDate
  const last = list.at(-1)?.workDate
  const notNoFirstAndNotNoLast = !!first && !!last

  const sameDays =
    useQuery({
      ...rangeEntriesQuery({ from: first ?? '', to: last ?? '' }),
      enabled: notNoFirstAndNotNoLast,
    }).data ?? list
  const finish = useFinishTask()
  const resume = useResumeTask()
  const updateNote = useUpdateNote()
  const [summarizing, setSummarizing] = useState(false)

  const latest = list.at(-1)
  const type = types.find((workType) => workType.id === task.taskTypeId)
  const finishedAt = list.find((entry) => entry.finishedAt)?.finishedAt ?? null
  const insights = taskInsights({ sessions: list, sameDays })
  const estimate = maxEstimate({ entries: list })

  const color = type?.color ?? 'var(--wt-custom)'
  const projectValue = projects.find(
    (project) => project.id === latest?.projectId,
  )
  const storyPoints = maxPoints({ entries: list })
  const noEstimateOrNoInsights = estimate === null || !insights

  const overEstimate = noEstimateOrNoInsights ? 0 : insights.minutes - estimate
  const typeOf = (id: string) => types.find((workType) => workType.id === id)
  const toggleFinished = () =>
    finish.mutate({ ref: task, finished: finishedAt === null })
  const resumeValue = () => latest && resume.mutate(latest.id)
  const openSummary = () => setSummarizing(true)
  const closeSummary = () => setSummarizing(false)
  const saveNote = (id: string, note: string) =>
    updateNote.mutateAsync({ id, note })

  const saved = (entries: ReadonlyArray<TimeEntry>) => {
    const next = entries.at(-1)
    if (next) {
      onRename({
        title: next.title,
        link: next.link,
        taskTypeId: next.taskTypeId,
      })
    }
  }

  return {
    task,
    pending: sessions.isPending,
    sessions: list,
    sameDays,
    latest,
    insights,
    types,
    type,
    color,
    project: projectValue,
    sp: storyPoints,
    estimate,
    /** Czas ponad estymatę (ujemny = poniżej, 0 = bez estymaty). */
    overEstimate,
    finishedAt,
    finishing: finish.isPending,
    resuming: resume.isPending,
    summarizing,
    typeOf,
    // akcje
    toggleFinished,
    resume: resumeValue,
    openSummary,
    closeSummary,
    saveNote,
    /** Zapis szczegółów zmienia tytuł albo link, więc i adres strony. */
    saved,
  }
}

export type TaskViewModel = ReturnType<typeof useTaskViewModel>
