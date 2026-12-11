import { addDays } from '#/shared/domain/dates'
import type { TaskRow } from '#/features/reports/domain/report'
import type { DateSpan } from '#/features/sprints/domain/sprints'
import { EstimateStatus } from '#/features/sprints/domain/sprint-stats'

/** Filtr estymaty bez zawężania (obok EstimateStatus). */
export enum AnyEstimate {
  All = 'all',
}

/** Cokolwiek, co niesie wiersz zadania (element listy, wynik filtra). */
export interface TaskRowHolder {
  row: TaskRow
}

export interface EstimateStatusHolder {
  status: EstimateStatus
}

export interface TaskListItem {
  row: TaskRow
  estimate: EstimateStatusHolder | null
}

export enum TaskGrouping {
  Kind = 'kind',
  Day = 'day',
  None = 'none',
}
export enum TaskStatus {
  Open = 'open',
  Running = 'running',
  Done = 'done',
}
export enum TaskStatusFilter {
  All = 'all',
  Open = 'open',
  Done = 'done',
}

export interface TaskStatusProps {
  row: Pick<TaskRow, 'key' | 'running'>
  finished: ReadonlySet<string>
}

/** Stan zadania na liście: trwa (timer), zakończone (oznaczone) albo w toku. */
export const taskStatus = (props: TaskStatusProps): TaskStatus => {
  const { row, finished } = props

  const isKeyInFinished = finished.has(row.key)

  const rowStatus = row.running
    ? TaskStatus.Running
    : isKeyInFinished
      ? TaskStatus.Done
      : TaskStatus.Open

  return rowStatus
}

export interface MatchesStatusProps {
  status: TaskStatus
  filter: TaskStatusFilter
}

export const matchesStatus = (props: MatchesStatusProps) => {
  const { status, filter } = props

  const isDoneFilter = filter === TaskStatusFilter.Done

  const matchesDoneFilter = isDoneFilter
    ? status === TaskStatus.Done
    : status !== TaskStatus.Done

  return filter === TaskStatusFilter.All || matchesDoneFilter
}

export interface TaskGroup<T> {
  /** id rodzaju pracy, data (YYYY-MM-DD) albo 'all'. */
  key: string
  items: Array<T>
  minutes: number
}

export interface GroupTaskListProps<T extends TaskRowHolder> {
  items: ReadonlyArray<T>
  by: TaskGrouping
}

/**
 * Grupy listy zadań: według rodzaju pracy (najwięcej czasu najpierw), według dnia
 * ostatniej pracy (najnowszy najpierw) albo jedna grupa. Kolejność w grupie zostaje.
 */
export function groupTaskList<T extends TaskRowHolder>(
  props: GroupTaskListProps<T>,
): Array<TaskGroup<T>> {
  const { items, by } = props

  const isUngrouped = by === TaskGrouping.None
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
    const isKind = by === TaskGrouping.Kind

    const key = isKind ? item.row.taskTypeId : item.row.last
    const group = groups.get(key) ?? { key, items: [], minutes: 0 }

    group.items.push(item)
    group.minutes += item.row.minutes
    groups.set(key, group)
  }

  return [...groups.values()].sort((left, right) => {
    const isKindGrouping = by === TaskGrouping.Kind

    const leftValue = isKindGrouping
      ? right.minutes - left.minutes || left.key.localeCompare(right.key)
      : right.key.localeCompare(left.key)

    return leftValue
  })
}

/** Okresy listy zadań (dni wstecz) i limit planu Free. */
export enum TaskPeriodId {
  Last30Days = 'd30',
  Last90Days = 'd90',
  Last365Days = 'd365',
}

export const TASK_PERIOD_IDS = Object.values(TaskPeriodId)

export const TASK_PERIODS: Readonly<Record<TaskPeriodId, number>> = {
  [TaskPeriodId.Last30Days]: 30,
  [TaskPeriodId.Last90Days]: 90,
  [TaskPeriodId.Last365Days]: 365,
}
/** Okres albo konkretny sprint (`sprint:<id>`). */
export type TaskPeriodChoice = TaskPeriodId | `sprint:${string}`

export interface SprintChoiceProps {
  sprintId: string
}

/** Wybór okresu listy zadań dla jednego sprintu (`sprint:<id>`). */
export const sprintChoice = (props: SprintChoiceProps): TaskPeriodChoice => {
  const { sprintId } = props

  return `sprint:${sprintId}`
}

export interface TaskPeriodRangeOptions {
  choice: TaskPeriodChoice
  sprint: DateSpan | undefined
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
export function taskPeriodRange(props: TaskPeriodRangeProps) {
  const { options } = props

  const { sprint, today, oldest } = options
  if (sprint) {
    const startsBeforeHistory = oldest && sprint.startsOn < oldest

    const from = startsBeforeHistory ? oldest : sprint.startsOn
    const hasEnded = sprint.endsOn < today

    const to = hasEnded ? sprint.endsOn : today

    return {
      from,
      to,
    }
  }

  const isKnownPeriod = options.choice in TASK_PERIODS

  const chosenPeriod = isKnownPeriod
    ? TASK_PERIODS[options.choice as TaskPeriodId]
    : TASK_PERIODS[TaskPeriodId.Last30Days]

  const days = options.freeDays ?? chosenPeriod

  const from = addDays({ value: today, days: -(days - 1) })

  return { from, to: today }
}

/** Filtry listy zadań; `query` już małymi literami i bez spacji na brzegach. */
/** Filtr estymaty: wszystkie zadania albo jeden stan względem estymaty. */
export type EstimateFilter = AnyEstimate | EstimateStatus

/** Kolejność opcji filtra estymaty w liście zadań. */
export const ESTIMATE_FILTERS: ReadonlyArray<EstimateFilter> = [
  AnyEstimate.All,
  EstimateStatus.Over,
  EstimateStatus.Within,
  EstimateStatus.Under,
]

export interface TaskFilters {
  query: string
  typeId: string
  estimate: EstimateFilter
  status: TaskStatusFilter
}

export const NO_TASK_FILTERS: TaskFilters = {
  query: '',
  typeId: '',
  estimate: AnyEstimate.All,
  status: TaskStatusFilter.All,
}

export interface MatchesTaskQueryProps {
  row: TaskRow
  query: string
}

/** Czy zadanie pasuje do wpisanego tekstu: tytuł, link albo numer ticketu. */
export const matchesTaskQuery = (props: MatchesTaskQueryProps) => {
  const { row, query } = props

  return (
    !query ||
    row.title.toLocaleLowerCase().includes(query) ||
    (row.link?.toLocaleLowerCase().includes(query) ?? false) ||
    (row.taskKey?.toLocaleLowerCase().includes(query) ?? false)
  )
}

export interface FilterTaskRowsProps<T extends TaskListItem> {
  rows: ReadonlyArray<T>
  filters: TaskFilters
  finished: ReadonlySet<string>
}

/** Zadania po filtrach (rodzaj, wycena, stan, tekst). */
export function filterTaskRows<T extends TaskListItem>(
  props: FilterTaskRowsProps<T>,
): Array<T> {
  const { rows, filters, finished } = props

  return rows.filter(({ row, estimate }) => {
    const matchesFilters =
      (!filters.typeId || row.taskTypeId === filters.typeId) &&
      (filters.estimate === AnyEstimate.All ||
        estimate?.status === filters.estimate) &&
      matchesStatus({
        status: taskStatus({ row, finished }),
        filter: filters.status,
      }) &&
      matchesTaskQuery({ row, query: filters.query })

    return matchesFilters
  })
}

export interface ActiveFilterCountProps {
  filters: TaskFilters
  choice: TaskPeriodChoice
}

/** Ile filtrów odbiega od domyślnych (licznik na przycisku „Filtry” na telefonie). */
export const activeFilterCount = (props: ActiveFilterCountProps) => {
  const { filters, choice } = props

  return [
    filters.typeId !== '',
    filters.estimate !== AnyEstimate.All,
    filters.status !== TaskStatusFilter.All,
    choice !== TaskPeriodId.Last30Days,
  ].filter(Boolean).length
}
