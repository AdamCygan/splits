import { entriesApi } from '../data/api'
import { taskQueryKey } from '../data/queries'
import { useQuery } from '@tanstack/react-query'
import { scaleQuery } from '#/features/story-points/data/queries'
import {
  earnedPoints,
  taskBudget,
} from '#/features/story-points/domain/sp-scale'
import { maxEstimate, maxPoints } from '#/features/tasks/domain/summary'
import type { TimeEntry } from '#/features/time-entries/data/dto'
import { unwrap } from '#/lib/api-client'

interface RunningMinutesProps {
  entry: TimeEntry | undefined
}

const runningMinutes = ({ entry }: RunningMinutesProps) =>
  entry?.running && entry.startedAt
    ? Math.max(
        0,
        Math.floor((Date.now() - Date.parse(entry.startedAt)) / 60_000),
      )
    : 0

export interface TaskProgressProps {
  entry: TimeEntry | undefined
}

/**
 * Postęp zadania w SP: cały przepracowany czas (wszystkie dni plus trwający timer)
 * względem budżetu (estymata albo skala SP). null = brak SP albo budżetu.
 */
export function useTaskProgress({ entry }: TaskProgressProps) {
  const scale = useQuery(scaleQuery).data ?? []
  const ref = entry
    ? { title: entry.title, link: entry.link, taskTypeId: entry.taskTypeId }
    : null
  const sessions = useQuery({
    queryKey: ref ? taskQueryKey({ ref }) : ['none'],
    queryFn: () => unwrap({ promise: entriesApi.forTask(ref!) }),
    enabled: !!ref,
  }).data
  const isLoading = !entry || !sessions
  if (isLoading) {
    return null
  }

  const all = [...sessions, ...(entry.running ? [entry] : [])]
  const storyPoints = maxPoints({ entries: all })
  const estimate = maxEstimate({ entries: all })
  const budget = taskBudget({ storyPoints, estimateMinutes: estimate, scale })
  const hasNoBudget = storyPoints === null || budget === null
  if (hasNoBudget) {
    return null
  }

  const worked =
    sessions.reduce((sum, session) => sum + session.durationMinutes, 0) +
    runningMinutes({ entry })

  const earned = earnedPoints({
    storyPoints,
    workedMinutes: worked,
    budgetMinutes: budget,
  })
  const over = Math.max(0, worked - budget)
  const fromEstimate = estimate !== null

  return {
    sp: storyPoints,
    budget,
    worked,
    earned,
    over,
    fromEstimate,
  }
}
