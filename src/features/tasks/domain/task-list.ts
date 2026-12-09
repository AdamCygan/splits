import { addDays } from '#/shared/domain/dates'
import type { TaskRow } from '#/features/reports/domain/report'
import type { EstimateStatus } from '#/features/sprints/domain/sprint-stats'

export type TaskGrouping = 'kind' | 'day' | 'none'
export type TaskStatus = 'open' | 'running' | 'done'
export type TaskStatusFilter = 'all' | 'open' | 'done'

export interface TaskStatusProps {
  row: Pick<TaskRow, 'key' | 'running'>
  finished: ReadonlySet<string>
}

/** Stan zadania na liście: trwa (timer), zakończone (oznaczone) albo w toku. */
export const taskStatus = ({ row, finished }: TaskStatusProps): TaskStatus =>
  row.running ? 'running' : finished.has(row.key) ? 'done' : 'open'

export interface MatchesStatusProps {
  status: TaskStatus
  filter: TaskStatusFilter
}

export const matchesStatus = ({ status, filter }: MatchesStatusProps) =>
  filter === 'all' ||
  (filter === 'done' ? status === 'done' : status !== 'done')

export interface TaskGroup<T> {
  /** id rodzaju pracy, data (YYYY-MM-DD) albo 'all'. */
  key: string
  items: Array<T>
  minutes: number
}

export interface GroupTaskListProps<T extends { row: TaskRow }> {
  items: ReadonlyArray<T>
  by: TaskGrouping
}

/**
 * Grupy listy zadań: według rodzaju pracy (najwięcej czasu najpierw), według dnia
 * ostatniej pracy (najnowszy najpierw) albo jedna grupa. Kolejność w grupie zostaje.
 */
export function groupTaskList<T extends { row: TaskRow }>({
  items,
  by,
}: GroupTaskListProps<T>): Array<TaskGroup<T>> {
  const isUngrouped = by === 'none'
  if (isUngrouped) {
    return [
      {
        key: 'all',
        items: [...items],
        minutes: items.reduce(
          (accumulator, item) => accumulator + item.row.minutes,
          0,
        ),
      },
    ]
  }

  const groups = new Map<string, TaskGroup<T>>()

  for (const item of items) {
    const key = by === 'kind' ? item.row.taskTypeId : item.row.last
    const group = groups.get(key) ?? { key, items: [], minutes: 0 }

    group.items.push(item)
    group.minutes += item.row.minutes
    groups.set(key, group)
  }

  return [...groups.values()].sort((left, right) =>
    by === 'kind'
      ? right.minutes - left.minutes || left.key.localeCompare(right.key)
      : right.key.localeCompare(left.key),
  )
}

/** Okresy listy zadań (dni wstecz) i limit planu Free. */
export const TASK_PERIODS = { d30: 30, d90: 90, d365: 365 } as const
export type TaskPeriodId = keyof typeof TASK_PERIODS
/** Okres albo konkretny sprint (`sprint:<id>`). */
export type TaskPeriodChoice = TaskPeriodId | `sprint:${string}`

export interface TaskPeriodRangeOptions {
  choice: TaskPeriodChoice
  sprint: { startsOn: string; endsOn: string } | undefined
  today: string
  oldest: string | null
  freeDays: number | null
}

export interface TaskPeriodRangeProps {
  options: TaskPeriodRangeOptions
}

/**
 * Zakres dat listy zadań: sprint (do dziś, nie starszy niż limit planu) albo ostatnie
 * N dni. `oldest` = najstarszy dzień dostępny w planie (null = bez limitu).
 */
export function taskPeriodRange({ options }: TaskPeriodRangeProps) {
  const { sprint, today, oldest } = options
  if (sprint) {
    const from = oldest && sprint.startsOn < oldest ? oldest : sprint.startsOn
    const to = sprint.endsOn < today ? sprint.endsOn : today

    return {
      from,
      to,
    }
  }

  const days =
    options.freeDays ??
    (options.choice in TASK_PERIODS
      ? TASK_PERIODS[options.choice as TaskPeriodId]
      : TASK_PERIODS.d30)

  const from = addDays({ value: today, days: -(days - 1) })

  return { from, to: today }
}

/** Filtry listy zadań; `query` już małymi literami i bez spacji na brzegach. */
export interface TaskFilters {
  query: string
  typeId: string
  estimate: 'all' | EstimateStatus
  status: TaskStatusFilter
}

export const NO_TASK_FILTERS: TaskFilters = {
  query: '',
  typeId: '',
  estimate: 'all',
  status: 'all',
}

export interface MatchesTaskQueryProps {
  row: TaskRow
  query: string
}

/** Czy zadanie pasuje do wpisanego tekstu: tytuł, link albo numer ticketu. */
export const matchesTaskQuery = ({ row, query }: MatchesTaskQueryProps) =>
  !query ||
  row.title.toLocaleLowerCase().includes(query) ||
  (row.link?.toLocaleLowerCase().includes(query) ?? false) ||
  (row.taskKey?.toLocaleLowerCase().includes(query) ?? false)

export interface FilterTaskRowsProps<
  T extends { row: TaskRow; estimate: { status: EstimateStatus } | null },
> {
  rows: ReadonlyArray<T>
  filters: TaskFilters
  finished: ReadonlySet<string>
}

/** Zadania po filtrach (rodzaj, wycena, stan, tekst). */
export function filterTaskRows<
  T extends { row: TaskRow; estimate: { status: EstimateStatus } | null },
>({ rows, filters, finished }: FilterTaskRowsProps<T>): Array<T> {
  return rows.filter(
    ({ row, estimate }) =>
      (!filters.typeId || row.taskTypeId === filters.typeId) &&
      (filters.estimate === 'all' || estimate?.status === filters.estimate) &&
      matchesStatus({
        status: taskStatus({ row, finished }),
        filter: filters.status,
      }) &&
      matchesTaskQuery({ row, query: filters.query }),
  )
}

export interface ActiveFilterCountProps {
  filters: TaskFilters
  choice: TaskPeriodChoice
}

/** Ile filtrów odbiega od domyślnych (licznik na przycisku „Filtry” na telefonie). */
export const activeFilterCount = ({
  filters,
  choice,
}: ActiveFilterCountProps) =>
  [
    filters.typeId !== '',
    filters.estimate !== 'all',
    filters.status !== 'all',
    choice !== 'd30',
  ].filter(Boolean).length
