import { useDeferredValue, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { TimeEntry } from '#/features/time-entries/data/dto'
import { todayIn } from '#/shared/domain/dates'
import {
  groupTasks,
  sortRows,
  totalsOf,
  TaskSort,
} from '#/features/reports/domain/report'
import type { TaskRow } from '#/features/reports/domain/report'
import {
  estimateOf,
  EstimateStatus,
} from '#/features/sprints/domain/sprint-stats'
import { startedSprints } from '#/features/sprints/domain/sprints'
import { aggregateTasks } from '#/features/tasks/domain/task-groups'
import {
  NO_TASK_FILTERS,
  activeFilterCount,
  filterTaskRows,
  groupTaskList,
  taskPeriodRange,
  taskStatus,
  TaskGrouping,
  TaskStatus,
  TaskStatusFilter,
  AnyEstimate,
  TaskPeriodId,
  sprintChoice,
} from '#/features/tasks/domain/task-list'
import type {
  TaskFilters,
  TaskPeriodChoice,
} from '#/features/tasks/domain/task-list'
import { historyStart } from '#/features/settings/domain/workday'
import { FREE_LIMITS, hasProAccess } from '#/features/billing/domain/plans'
import { meQuery } from '#/features/account/data/client/queries'
import { scaleQuery } from '#/features/story-points/data/client/queries'
import { settingsQuery } from '#/features/settings/data/client/queries'
import { sprintsQuery } from '#/features/sprints/data/client/queries'
import { taskTypesQuery } from '#/features/task-types/data/client/queries'
import { useResumeTask } from '#/features/time-entries/controllers/use-timer'
import { rangeEntriesQuery } from '#/features/time-entries/data/client/queries'
import { SortDir } from '#/shared/domain/sort'

/** Ile zadań pokazujemy naraz (dalej „Pokaż więcej”). */
export const PAGE = 30

export interface TasksProps {
  /** Sprint z adresu (?sprint=): od razu pokazuje jego zadania. */
  sprint?: string
  onSprintChange?: (sprintId: string | undefined) => void
}

/**
 * ViewModel strony Zadania: okres albo sprint, filtry, sortowanie i grupowanie,
 * zadania z wycenami i liczby nad listą. Reguły (zakres dat, filtry, stan zadania)
 * są w domain/task-list i domain/task-groups.
 */
export function useTasksViewModel(props: TasksProps) {
  const { sprint: initialSprint, onSprintChange } = props

  const settings = useQuery(settingsQuery).data
  const user = useQuery(meQuery).data
  const types = useQuery(taskTypesQuery).data ?? []
  const scale = useQuery(scaleQuery).data ?? []
  const allSprints = useQuery(sprintsQuery).data ?? []
  const today = todayIn({ timeZone: settings?.timezone })
  const isFree = !hasProAccess({ user })
  const historyDays = isFree ? FREE_LIMITS.historyDays : null

  const oldest = historyStart({
    today,
    historyDays,
  })

  const initialChoice: TaskPeriodChoice = initialSprint
    ? sprintChoice({ sprintId: initialSprint })
    : TaskPeriodId.Last30Days

  const [choice, setChoice] = useState<TaskPeriodChoice>(initialChoice)
  const [search, setSearch] = useState('')
  const [filters, setFilters] =
    useState<Omit<TaskFilters, 'query'>>(NO_TASK_FILTERS)
  const [grouping, setGrouping] = useState<TaskGrouping>(TaskGrouping.Kind)
  const [sort, setSort] = useState<TaskSort>(TaskSort.Last)
  const [limit, setLimit] = useState(PAGE)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [summarizing, setSummarizing] = useState<TimeEntry | null>(null)
  const [deletingTask, setDeletingTask] = useState<TaskRow | null>(null)
  const query = useDeferredValue(search).trim().toLocaleLowerCase()
  const resume = useResumeTask()

  // Sprinty, które już się zaczęły (najnowsze pierwsze); w Free tylko te z ostatnich 30 dni.
  const sprintOptions = startedSprints({
    sprints: allSprints,
    today,
    oldest,
  }).slice(0, 26)
  const choiceStartsWithSprint = choice.startsWith('sprint:')

  const sprint = choiceStartsWithSprint
    ? allSprints.find(
        (allSprint) => sprintChoice({ sprintId: allSprint.id }) === choice,
      )
    : undefined
  const { from, to } = taskPeriodRange({
    options: {
      choice,
      sprint,
      today,
      oldest,
      freeDays: historyDays,
    },
  })
  const entries = useQuery(rangeEntriesQuery({ from, to }))

  const { rows, latest, finished } = useMemo(() => {
    const list = entries.data ?? []
    // Ostatnia sesja zadania: z niej startuje „Kontynuuj” i podsumowanie.
    const tasks = aggregateTasks({ entries: list })

    const isTitle = sort === TaskSort.Title

    const direction = isTitle ? SortDir.Asc : SortDir.Desc

    const sortedRows = sortRows({
      rows: groupTasks({ entries: list, types }),
      by: sort,
      direction,
    }).map((row) => ({ row, estimate: estimateOf({ row, scale }) }))
    const latestByKey = new Map(
      tasks.map((taskAggregate) => [taskAggregate.key, taskAggregate.latest]),
    )
    const finishedKeys = new Set(
      tasks
        .filter((taskAggregate) => taskAggregate.finished)
        .map((taskAggregate) => taskAggregate.key),
    )

    return {
      rows: sortedRows,
      latest: latestByKey,
      finished: finishedKeys,
    }
  }, [entries.data, types, scale, sort])

  const allFilters: TaskFilters = { ...filters, query }
  const filtered = filterTaskRows({ rows, filters: allFilters, finished })
  const visible = filtered.slice(0, limit)
  const estimated = filtered.filter(
    (listedTask) => listedTask.estimate !== null,
  )
  const typeOf = (id: string) => types.find((type) => type.id === id)

  // Zmiana filtrów wraca do pierwszej strony wyników.
  const setFilter = <TKey extends keyof typeof filters>(
    key: TKey,
    value: (typeof filters)[TKey],
  ) => {
    setFilters((currentFilters) => ({ ...currentFilters, [key]: value }))
    setLimit(PAGE)
  }

  const isFreeAndNoSprint = isFree && !sprint

  const choiceValue = isFreeAndNoSprint ? TaskPeriodId.Last30Days : choice
  const activeFilters = activeFilterCount({ filters: allFilters, choice })
  const filtering = Boolean(
    query ||
    filters.typeId ||
    filters.estimate !== AnyEstimate.All ||
    filters.status !== TaskStatusFilter.All,
  )
  const usedTypes = types.filter((type) =>
    rows.some((row) => row.row.taskTypeId === type.id),
  )
  const groups = groupTaskList({ items: visible, by: grouping })
  const longest = Math.max(
    1,
    ...visible.map((listedTask) => listedTask.row.minutes),
  )
  const totals = totalsOf({
    rows: filtered.map((listedTask) => listedTask.row),
  })
  const spTotal = filtered.reduce(
    (sum, listedTask) => sum + (listedTask.row.storyPoints ?? 0),
    0,
  )
  const doneCount = filtered.filter(
    (listedTask) =>
      taskStatus({ row: listedTask.row, finished }) === TaskStatus.Done,
  ).length
  const overCount = estimated.filter(
    (listedTask) => listedTask.estimate?.status === EstimateStatus.Over,
  ).length
  const hasMore = filtered.length > limit
  const moreCount = Math.min(PAGE, filtered.length - limit)
  const latestOf = (row: TaskRow) => latest.get(row.key)
  const statusOf = (row: TaskRow) => taskStatus({ row, finished })

  const setSearchValue = (value: string) => {
    setSearch(value)
    setLimit(PAGE)
  }

  const setChoiceValue = (next: TaskPeriodChoice) => {
    setChoice(next)
    setLimit(PAGE)
    const nextStartsWithSprint = next.startsWith('sprint:')

    const sprintId = nextStartsWithSprint ? next.slice(7) : undefined

    onSprintChange?.(sprintId)
  }

  const toggleFilters = () =>
    setFiltersOpen((currentFiltersOpen) => !currentFiltersOpen)

  const clearFilters = () => {
    setSearch('')
    setFilters(NO_TASK_FILTERS)
  }

  const showMore = () => setLimit((currentLimit) => currentLimit + PAGE)
  const resumeValue = (entry: TimeEntry) => resume.mutate(entry.id)
  const closeSummary = () => setSummarizing(null)
  const closeDelete = () => setDeletingTask(null)

  return {
    today,
    isFree,
    sprint,
    sprintOptions,
    choice: choiceValue,
    search,
    filters,
    grouping,
    sort,
    filtersOpen,
    activeFilters,
    filtering,
    pending: entries.isPending,
    usedTypes,
    filtered,
    visible,
    groups,
    longest,
    totals,
    spTotal,
    doneCount,
    estimatedCount: estimated.length,
    overCount,
    hasMore,
    moreCount,
    resumeBusy: resume.isPending,
    summarizing,
    deletingTask,
    typeOf,
    latestOf,
    statusOf,
    // akcje
    setSearch: setSearchValue,
    setFilter,
    setChoice: setChoiceValue,
    setGrouping,
    setSort,
    toggleFilters,
    clearFilters,
    showMore,
    resume: resumeValue,
    summarize: setSummarizing,
    closeSummary,
    askDelete: setDeletingTask,
    closeDelete,
  }
}

export type TasksViewModel = ReturnType<typeof useTasksViewModel>
export type TaskListItem = TasksViewModel['visible'][number]
