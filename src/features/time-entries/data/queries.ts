import type { TaskRef } from './dto'
import { entriesApi } from './api'
import { queryOptions } from '@tanstack/react-query'
import { unwrap } from '#/lib/api-client'

export const entryKeys = {
  all: ['time-entries'] as const,
  day: (workDate: string) => ['time-entries', 'day', workDate] as const,
  running: ['time-entries', 'running'] as const,
  paused: ['time-entries', 'paused'] as const,
  unfinished: ['time-entries', 'unfinished'] as const,
  range: (from: string, to: string) =>
    ['time-entries', 'range', from, to] as const,
}

export interface RangeEntriesQueryProps {
  from: string
  to: string
}

/** Wpisy z zakresu dni do raportów (unieważniane razem z innymi wpisami). */
export const rangeEntriesQuery = (props: RangeEntriesQueryProps) => {
  const { from, to } = props

  return queryOptions({
    queryKey: entryKeys.range(from, to),
    queryFn: () => unwrap({ promise: entriesApi.range(from, to) }),
  })
}

export interface EntriesQueryProps {
  workDate: string
}

export const entriesQuery = (props: EntriesQueryProps) => {
  const { workDate } = props

  return queryOptions({
    queryKey: entryKeys.day(workDate),
    queryFn: () => unwrap({ promise: entriesApi.list(workDate) }),
  })
}

export const pausedQuery = queryOptions({
  queryKey: entryKeys.paused,
  queryFn: () => unwrap({ promise: entriesApi.paused() }),
})

export const unfinishedQuery = queryOptions({
  queryKey: entryKeys.unfinished,
  queryFn: () => unwrap({ promise: entriesApi.unfinished() }),
})

export const runningQuery = queryOptions({
  queryKey: entryKeys.running,
  queryFn: () => unwrap({ promise: entriesApi.running() }),
})

export interface TaskQueryKeyProps {
  ref: TaskRef
}

/** Klucz zapytania o wszystkie sesje jednego zadania (unieważniany po zmianach wpisów). */
export const taskQueryKey = (props: TaskQueryKeyProps) => {
  const { ref } = props

  return [
    ...entryKeys.all,
    'task',
    ref.taskTypeId,
    ref.link ?? '',
    ref.title,
  ] as const
}

export interface TaskSessionsQueryProps {
  ref: TaskRef
}

/** Wszystkie sesje zadania, od najstarszej. */
export const taskSessionsQuery = (props: TaskSessionsQueryProps) => {
  const { ref } = props

  return queryOptions({
    queryKey: taskQueryKey({ ref }),
    queryFn: () => unwrap({ promise: entriesApi.forTask(ref) }),
  })
}

export interface TaskSearchQueryProps {
  query: string
}

/** Wyszukiwanie zadań po tytule albo linku (od 2 znaków), wyniki ważne 10 s. */
export const taskSearchQuery = (props: TaskSearchQueryProps) => {
  const { query } = props

  return queryOptions({
    queryKey: [...entryKeys.all, 'search', query],
    queryFn: () => unwrap({ promise: entriesApi.search(query) }),
    enabled: query.length >= 2,
    staleTime: 10_000,
  })
}
