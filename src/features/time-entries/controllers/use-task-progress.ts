import { entriesApi } from '../data/client/api'
import { taskQueryKey } from '../data/client/queries'
import { useQuery } from '@tanstack/react-query'
import { scaleQuery } from '#/features/story-points/data/client/queries'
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

const runningMinutes = (props: RunningMinutesProps) => {
  const { entry } = props

  const startedAt = entry?.startedAt
  const isRunningWithStart = entry?.running && startedAt

  const liveMinutes = isRunningWithStart
    ? Math.max(0, Math.floor((Date.now() - Date.parse(startedAt)) / 60_000))
    : 0

  return liveMinutes
}

export interface TaskProgressProps {
  entry: TimeEntry | undefined
}

/**
 * Postęp zadania w SP: cały przepracowany czas (wszystkie dni plus trwający timer)
 * względem budżetu (estymata albo skala SP). null = brak SP albo budżetu.
 */
export function useTaskProgress(props: TaskProgressProps) {
  const { entry } = props

  const scale = useQuery(scaleQuery).data ?? []
  const ref = entry
    ? { title: entry.title, link: entry.link, taskTypeId: entry.taskTypeId }
    : null
  const queryKey = ref ? taskQueryKey({ ref }) : ['none']

  const sessions = useQuery({
    queryKey,
    queryFn: () => unwrap({ promise: entriesApi.forTask(ref!) }),
    enabled: !!ref,
  }).data
  const isLoading = !entry || !sessions
  if (isLoading) {
    return null
  }

  const runningEntries = entry.running ? [entry] : []

  const all = [...sessions, ...runningEntries]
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
