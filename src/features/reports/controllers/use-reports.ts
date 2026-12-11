import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { toast } from 'sonner'
import { selectable } from '#/shared/domain/archive'
import type { TaskRef } from '#/features/time-entries/data/dto'
import { addDays, todayIn } from '#/shared/domain/dates'
import { percentOf } from '#/shared/domain/numbers'
import {
  PeriodPreset,
  byType,
  groupTasks,
  isValidRange,
  nextSort,
  reportCsv,
  reportRange,
  sortRows,
  sprintPeriod,
  totalsOf,
  withElapsed,
  TaskSort,
  CustomPeriod,
} from '#/features/reports/domain/report'
import type {
  ReportPeriod,
  ReportRange,
  SortState,
} from '#/features/reports/domain/report'
import {
  currentSprint,
  startedSprints,
} from '#/features/sprints/domain/sprints'
import { historyStart } from '#/features/settings/domain/workday'
import { FREE_LIMITS, hasProAccess } from '#/features/billing/domain/plans'
import { meQuery } from '#/features/account/data/client/queries'
import { projectsQuery } from '#/features/projects/data/client/queries'
import { settingsQuery } from '#/features/settings/data/client/queries'
import { sprintsQuery } from '#/features/sprints/data/client/queries'
import { taskTypesQuery } from '#/features/task-types/data/client/queries'
import { rangeEntriesQuery } from '#/features/time-entries/data/client/queries'
import { useI18n, useMessages } from '#/i18n/context'
import { formatDateRange } from '#/i18n/format'
import { reportsMessages } from '#/i18n/messages/reports'
import { downloadFile } from '#/lib/download'
import type { ChartBucket } from '../domain/charts'
import { ChartUnit } from '#/features/reports/domain/charts'
import { SortDir } from '#/shared/domain/sort'

/** Ile ostatnich sprintów pokazujemy w wyborze okresu. */
const RECENT_SPRINTS = 8

export interface ReportsViewModelOptions {
  initialSprintId?: string
}

/**
 * ViewModel Raportów: okres (sprint, kalendarz, własne daty) przycięty do planu, filtr
 * rodzaju, sortowanie tabeli, liczby, podział na rodzaje i eksport CSV.
 */
export function useReportsViewModel(props: ReportsViewModelOptions) {
  const { initialSprintId } = props

  const messages = useMessages({ dictionary: reportsMessages })
  const { locale } = useI18n()
  const navigate = useNavigate()
  const settings = useQuery(settingsQuery).data
  const user = useQuery(meQuery).data
  const sprints = useQuery(sprintsQuery).data ?? []
  const types = useQuery(taskTypesQuery).data ?? []
  const projects = useQuery(projectsQuery).data ?? []
  const today = todayIn({ timeZone: settings?.timezone })
  const isFree = !hasProAccess({ user })
  const historyDays = isFree ? FREE_LIMITS.historyDays : null

  const oldest = historyStart({
    today,
    historyDays,
  })

  const [editing, setEditing] = useState<TaskRef | null>(null)
  const initialChosen: ReportPeriod | null = initialSprintId
    ? sprintPeriod({ sprintId: initialSprintId })
    : null

  const [chosen, setChosen] = useState<ReportPeriod | null>(initialChosen)
  const [custom, setCustom] = useState<ReportRange>(() => ({
    from: addDays({ value: today, days: -13 }),
    to: today,
  }))
  const [typeId, setTypeId] = useState('')
  const [sort, setSort] = useState<SortState>({
    by: TaskSort.Minutes,
    dir: SortDir.Desc,
  })

  const started = startedSprints({ sprints, today }).slice(0, RECENT_SPRINTS)
  // Sprint z linku (strona Sprinty) może być starszy niż ostatnie: dokładamy go do listy.
  const linked = sprints.find(
    (listedSprint) => listedSprint.id === initialSprintId,
  )
  const hasLinkedAndIsNotLinkedInStarted = linked && !started.includes(linked)

  const recent = hasLinkedAndIsNotLinkedInStarted
    ? [...started, linked]
    : started
  const current = currentSprint({ sprints: recent, today })
  const fallback: ReportPeriod = current
    ? sprintPeriod({ sprintId: current.id })
    : PeriodPreset.ThisWeek
  // Nieznany sprint w adresie (usunięty, cudzy) = zwykły domyślny okres.
  const isStaleSprintChoice =
    chosen?.startsWith('sprint:') &&
    sprints.length > 0 &&
    !sprints.some(
      (listedSprint) => sprintPeriod({ sprintId: listedSprint.id }) === chosen,
    )

  const period: ReportPeriod = isStaleSprintChoice
    ? fallback
    : (chosen ?? fallback)
  const periodStartsWithSprint = period.startsWith('sprint:')

  const sprint = periodStartsWithSprint
    ? sprints.find(
        (listedSprint) =>
          sprintPeriod({ sprintId: listedSprint.id }) === period,
      )
    : undefined
  const { range, clamped } = reportRange({
    options: {
      period,
      sprint,
      custom,
      today,
      weekStartsOn: settings?.weekStartsOn ?? 1,
      oldest,
    },
  })
  const valid = isValidRange({ range })

  const entries = useQuery({
    ...rangeEntriesQuery({ from: range.from, to: range.to }),
    enabled: valid,
  })

  const allRows = useMemo(
    () =>
      groupTasks({
        entries: withElapsed({ entries: entries.data ?? [], now: Date.now() }),
        types,
      }),
    [entries.data, types],
  )
  const rows = typeId
    ? allRows.filter((taskRow) => taskRow.taskTypeId === typeId)
    : allRows
  const sorted = sortRows({ rows, by: sort.by, direction: sort.dir })
  const typeRows = byType({
    rows: allRows,
    typeOrder: types.map((type) => type.id),
  })
  const allMinutes = typeRows.reduce((sum, typeRow) => sum + typeRow.minutes, 0)
  const typeOf = (id: string) => types.find((type) => type.id === id)
  const projectOf = (id: string | null) =>
    projects.find((project) => project.id === id)

  const customValid = isValidRange({ range: custom })
  const periodLabel = valid
    ? formatDateRange({ locale, from: range.from, to: range.to })
    : ''
  const pending = entries.isPending && valid
  const activeTypes = selectable({ items: types })
  const chartEntries = (entries.data ?? []).filter((entry) => {
    const matchesType = !typeId || entry.taskTypeId === typeId

    return matchesType
  })
  const totals = totalsOf({ rows })
  const sessions = rows.reduce((sum, taskRow) => sum + taskRow.sessions, 0)
  const percent = (minutes: number) =>
    percentOf({ part: minutes, total: allMinutes })
  const toggleType = (id: string) =>
    setTypeId((currentTypeId) => {
      const isCurrentType = currentTypeId === id

      const toggledTypeId = isCurrentType ? '' : id

      return toggledTypeId
    })
  const toggleSort = (by: TaskSort) =>
    setSort((currentSort) => nextSort({ sort: currentSort, by }))
  const closeEdit = () => setEditing(null)

  const openBucket = (chartBucket: ChartBucket) => {
    const isDayBucket = chartBucket.unit === ChartUnit.Day
    if (isDayBucket) {
      void navigate({ to: '/app/day', search: { date: chartBucket.from } })
    } else {
      setCustom({ from: chartBucket.from, to: chartBucket.to })
      setChosen(CustomPeriod.Custom)
    }
  }

  const exportCsv = () => {
    const csv = reportCsv({
      rows: sorted,
      labels: {
        head: messages.csvHead,
        typeName: (id) => typeOf(id)?.name ?? '',
        projectName: (id) => projectOf(id)?.name ?? '',
      },
    })

    // BOM: Excel rozpoznaje wtedy UTF-8 i polskie znaki.
    downloadFile({
      name: `timeblame-report-${range.from}_${range.to}.csv`,
      parts: ['﻿', csv],
      type: 'text/csv;charset=utf-8',
    })
    toast.success(messages.exported)
  }

  return {
    today,
    isFree,
    oldest,
    clamped,
    recent,
    current,
    period,
    custom,
    customValid,
    typeId,
    sort,
    range,
    valid,
    periodLabel,
    pending,
    activeTypes,
    types,
    allRows,
    rows,
    sorted,
    // Wykresy liczą się z tych samych danych co tabela: filtr rodzaju zawęża wszystko.
    chartEntries,
    totals,
    sessions,
    typeRows,
    editing,
    typeOf,
    projectOf,
    /** Udział rodzaju w całym czasie okresu (bez filtra), w procentach. */
    percent,
    // akcje
    choosePeriod: setChosen,
    setCustom,
    setTypeId,
    toggleType,
    toggleSort,
    edit: setEditing,
    closeEdit,
    /** Słupek wykresu: dzień otwiera widok dnia, tydzień/miesiąc zawęża raport. */
    openBucket,
    exportCsv,
  }
}

export type ReportsViewModel = ReturnType<typeof useReportsViewModel>
