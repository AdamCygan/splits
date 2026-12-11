import type { TaskType } from '#/features/task-types/data/dto'
import type { TimeEntry } from '#/features/time-entries/data/dto'
import {
  addDays,
  diffDays,
  isValidDate,
  startOfWeek,
} from '#/shared/domain/dates'
import { toCsv } from '#/shared/domain/csv'
import { elapsedSeconds } from '#/features/time-entries/domain/entries'
import { extractTaskKey } from '#/features/task-types/domain/rules'
import { maxEstimate, maxPoints } from '#/features/tasks/domain/summary'
import { SortDir } from '#/shared/domain/sort'
import { FieldRequirement } from '#/features/task-types/domain/work-types'
import type { DateSpan } from '#/features/sprints/domain/sprints'

export interface ClampedRange {
  range: ReportRange
  clamped: boolean
}

/** Jeden wiersz raportu: zadanie (wszystkie jego wpisy w okresie) z SP i czasem. */
export interface TaskRow {
  key: string
  title: string
  link: string | null
  taskKey: string | null
  taskTypeId: string
  projectId: string | null
  /** SP zadania (największa wartość z wpisów); null = bez SP albo typ bez SP. */
  storyPoints: number | null
  minutes: number
  /** Ile z `minutes` to nadgodziny (0 = brak). */
  overtimeMinutes: number
  /** Opisy nadgodzin z wpisów zadania, od najstarszego. */
  overtimeNotes: Array<string>
  /** Estymata zadania podana przed pracą (największa z wpisów); null = brak. */
  estimateMinutes: number | null
  /** Ile z `minutes` to przedłużenia ponad plan (0 = brak) i ich powody. */
  extensionMinutes: number
  extensionNotes: Array<string>
  sessions: number
  days: number
  first: string
  last: string
  running: boolean
}

export interface TypeRow {
  taskTypeId: string
  minutes: number
  storyPoints: number
  tasks: number
  /** Zadania tego typu bez SP (żeby było widać, ile pracy nie ma wyceny). */
  withoutSp: number
}

export interface EstimatedTotals {
  tasks: number
  estimateMinutes: number
  actualMinutes: number
}

export interface ReportTotals {
  minutes: number
  /** Nadgodziny w okresie (część `minutes`). */
  overtimeMinutes: number
  storyPoints: number
  tasks: number
  /** Średni czas na 1 SP, liczony tylko z zadań, które mają SP; null = brak takich zadań. */
  minutesPerSp: number | null
  /** Przedłużenia w okresie (część `minutes`). */
  extensionMinutes: number
  /** Zadania z estymatą: ile ich jest, suma estymat i suma ich prawdziwego czasu. */
  estimated: EstimatedTotals
}

export interface TaskGroupKeyProps {
  entry: Pick<TimeEntry, 'link' | 'title' | 'taskTypeId'>
}

/** Klucz zadania jak w `sameTask`: ten sam link, a bez linku ten sam typ i tytuł. */
export function taskGroupKey(props: TaskGroupKeyProps) {
  const { entry } = props

  const link = entry.link?.trim()

  const groupKey = link
    ? `link:${link}`
    : `title:${entry.taskTypeId}:${entry.title.trim().toLocaleLowerCase()}`

  return groupKey
}

export interface CountsSpProps {
  requirement: FieldRequirement | undefined
}

/** SP liczą się w raporcie tylko dla typów, które mają SP (ukryte = zawsze bez SP). */
export function countsSp(props: CountsSpProps) {
  const { requirement } = props

  return requirement !== FieldRequirement.Hidden
}

export interface SpForTypeProps {
  type:
    Pick<TaskType, 'storyPointsRequirement' | 'defaultStoryPoints'> | undefined
  value: number | null | undefined
}

/** Wartość SP do zapisania dla typu: typ bez SP zawsze dostaje null. */
export function spForType(props: SpForTypeProps): number | null {
  const { type, value } = props

  const ignoresStoryPoints =
    !type || type.storyPointsRequirement === FieldRequirement.Hidden
  if (ignoresStoryPoints) {
    return null
  }

  const points = value ?? type.defaultStoryPoints
  const hasPoints = points !== null
  if (hasPoints) {
    return points
  }

  const isRequiredStoryPointsRequirement =
    type.storyPointsRequirement === FieldRequirement.Required

  const storyPoints = isRequiredStoryPointsRequirement ? 1 : null

  return storyPoints
}

export interface GroupTasksProps {
  entries: ReadonlyArray<TimeEntry>
  types: ReadonlyArray<Pick<TaskType, 'id' | 'storyPointsRequirement'>>
}

export function groupTasks(props: GroupTasksProps): Array<TaskRow> {
  const { entries, types } = props

  const requirement = new Map(
    types.map((type) => [type.id, type.storyPointsRequirement]),
  )
  const groups = new Map<string, Array<TimeEntry>>()

  for (const entry of entries) {
    const key = taskGroupKey({ entry })
    const list = groups.get(key)
    if (list) {
      list.push(entry)
    } else {
      groups.set(key, [entry])
    }
  }

  return [...groups].map(([key, list]) => {
    const sorted = [...list].sort((left, right) =>
      (left.workDate + (left.startTime ?? '') + left.createdAt).localeCompare(
        right.workDate + (right.startTime ?? '') + right.createdAt,
      ),
    )
    const latest = sorted.at(-1)!

    const taskKey = latest.link ? extractTaskKey({ url: latest.link }) : null
    const countsStoryPoints = countsSp({
      requirement: requirement.get(latest.taskTypeId),
    })

    const storyPointsValue = countsStoryPoints
      ? maxPoints({ entries: sorted })
      : null
    const minutes = sorted.reduce(
      (sum, timeEntry) => sum + timeEntry.durationMinutes,
      0,
    )
    const overtimeMinutes = sorted.reduce(
      (sum, timeEntry) => sum + (timeEntry.overtimeMinutes ?? 0),
      0,
    )
    const overtimeNotes = sorted.flatMap((timeEntry) => {
      const taskOvertimeNotes = timeEntry.overtimeNote
        ? [timeEntry.overtimeNote]
        : []

      return taskOvertimeNotes
    })
    const estimateMinutes = maxEstimate({ entries: sorted })
    const extensionMinutes = sorted.reduce(
      (sum, timeEntry) => sum + (timeEntry.extensionMinutes ?? 0),
      0,
    )
    const extensionNotes = sorted.flatMap((timeEntry) => {
      const taskExtensionNotes = timeEntry.extensionNote
        ? [timeEntry.extensionNote]
        : []

      return taskExtensionNotes
    })
    const daysValue = new Set(sorted.map((timeEntry) => timeEntry.workDate))
      .size
    const running = sorted.some((timeEntry) => timeEntry.running)

    return {
      key,
      title: latest.title,
      link: latest.link,
      taskKey,
      taskTypeId: latest.taskTypeId,
      projectId: latest.projectId,
      storyPoints: storyPointsValue,
      minutes,
      overtimeMinutes,
      overtimeNotes,
      estimateMinutes,
      extensionMinutes,
      extensionNotes,
      sessions: sorted.length,
      days: daysValue,
      first: sorted[0]!.workDate,
      last: latest.workDate,
      running,
    }
  })
}

export interface TotalsOfProps {
  rows: ReadonlyArray<TaskRow>
}

export function totalsOf(props: TotalsOfProps): ReportTotals {
  const { rows } = props

  const withSp = rows.filter((taskRow) => taskRow.storyPoints !== null)
  const storyPoints = withSp.reduce(
    (sum, taskRow) => sum + taskRow.storyPoints!,
    0,
  )
  const spMinutes = withSp.reduce((sum, taskRow) => sum + taskRow.minutes, 0)

  const minutes = rows.reduce((sum, taskRow) => sum + taskRow.minutes, 0)
  const overtimeMinutes = rows.reduce(
    (sum, taskRow) => sum + taskRow.overtimeMinutes,
    0,
  )
  const hasStoryPoints = storyPoints > 0

  const minutesPerSp = hasStoryPoints
    ? Math.round(spMinutes / storyPoints)
    : null
  const extensionMinutes = rows.reduce(
    (sum, taskRow) => sum + taskRow.extensionMinutes,
    0,
  )
  const estimated = rows.reduce(
    (accumulator, taskRow) => {
      const taskRowEstimateMinutes = taskRow.estimateMinutes
      const noEstimateMinutes = taskRowEstimateMinutes === null

      const accumulatorEstimateMinutes = accumulator.estimateMinutes
      const estimatedTotals = noEstimateMinutes
        ? accumulator
        : {
            tasks: accumulator.tasks + 1,
            estimateMinutes:
              accumulatorEstimateMinutes + taskRowEstimateMinutes,
            actualMinutes: accumulator.actualMinutes + taskRow.minutes,
          }

      return estimatedTotals
    },
    { tasks: 0, estimateMinutes: 0, actualMinutes: 0 },
  )

  return {
    minutes,
    overtimeMinutes,
    storyPoints,
    tasks: rows.length,
    minutesPerSp,
    extensionMinutes,
    estimated,
  }
}

export interface ByTypeProps {
  rows: ReadonlyArray<TaskRow>
  typeOrder: ReadonlyArray<string>
}

export interface OrderProps {
  id: string
}

export function byType(props: ByTypeProps): Array<TypeRow> {
  const { rows, typeOrder } = props

  const map = new Map<string, TypeRow>()

  for (const taskRow of rows) {
    const row = map.get(taskRow.taskTypeId) ?? {
      taskTypeId: taskRow.taskTypeId,
      minutes: 0,
      storyPoints: 0,
      tasks: 0,
      withoutSp: 0,
    }

    row.minutes += taskRow.minutes
    row.storyPoints += taskRow.storyPoints ?? 0
    row.tasks += 1
    const isUnestimated = taskRow.storyPoints === null
    if (isUnestimated) {
      row.withoutSp += 1
    }

    map.set(taskRow.taskTypeId, row)
  }

  const order = (props: OrderProps) => {
    const { id } = props

    const index = typeOrder.indexOf(id)

    const isUnlisted = index < 0

    const position = isUnlisted ? typeOrder.length : index

    return position
  }

  return [...map.values()].sort(
    (left, right) =>
      order({ id: left.taskTypeId }) - order({ id: right.taskTypeId }),
  )
}

export enum TaskSort {
  Minutes = 'minutes',
  StoryPoints = 'storyPoints',
  Title = 'title',
  Last = 'last',
}

export interface SortRowsProps {
  rows: ReadonlyArray<TaskRow>
  by: TaskSort
  direction: SortDir
}

export interface ValueProps {
  taskRow: TaskRow
}

export function sortRows(props: SortRowsProps): Array<TaskRow> {
  const { rows, by, direction } = props

  const isAscDirection = direction === SortDir.Asc

  const sign = isAscDirection ? 1 : -1

  const value = (props: ValueProps) => {
    const { taskRow } = props

    const isStoryPoints = by === TaskSort.StoryPoints
    const isMinutes = by === TaskSort.Minutes

    const sortValue = isStoryPoints
      ? (taskRow.storyPoints ?? -1)
      : isMinutes
        ? taskRow.minutes
        : 0

    return sortValue
  }

  return [...rows].sort((left, right) => {
    const isTitle = by === TaskSort.Title
    const isLast = by === TaskSort.Last

    const diff = isTitle
      ? left.title.localeCompare(right.title)
      : isLast
        ? left.last.localeCompare(right.last)
        : value({ taskRow: left }) - value({ taskRow: right })

    return (
      diff * sign ||
      right.minutes - left.minutes ||
      left.title.localeCompare(right.title)
    )
  })
}

export interface SortState {
  by: TaskSort
  dir: SortDir
}

export interface NextSortProps {
  sort: SortState
  by: TaskSort
}

/** Klik w nagłówek: ta sama kolumna odwraca kierunek, nowa startuje od naturalnego (tytuł A→Z, liczby malejąco). */
export const nextSort = (props: NextSortProps): SortState => {
  const { sort, by } = props

  const isSameColumn = sort.by === by
  const isAsc = sort.dir === SortDir.Asc
  const isTitle = by === TaskSort.Title

  const dir = isAsc ? SortDir.Desc : SortDir.Asc
  const defaultDir = isTitle ? SortDir.Asc : SortDir.Desc

  const toggledSort = isSameColumn ? { by, dir } : { by, dir: defaultDir }

  return toggledSort
}

export interface WithElapsedProps {
  entries: ReadonlyArray<TimeEntry>
  now: number
}

/** Działający timer liczymy do teraz, żeby raport nie pokazywał 0 minut. */
export const withElapsed = (props: WithElapsedProps): Array<TimeEntry> => {
  const { entries, now } = props

  return entries.map((timeEntry) => {
    const updatedTimeEntry = timeEntry.running
      ? {
          ...timeEntry,
          durationMinutes: Math.floor(
            elapsedSeconds({ startedAt: timeEntry.startedAt, now }) / 60,
          ),
        }
      : timeEntry

    return updatedTimeEntry
  })
}

// ---------- Okresy raportu ----------

export interface ReportRange {
  from: string
  to: string
}

/** Gotowe okresy raportu (wartości są też w adresie strony, np. ?period=last_week). */
export enum PeriodPreset {
  ThisWeek = 'this_week',
  LastWeek = 'last_week',
  ThisMonth = 'this_month',
  LastMonth = 'last_month',
  Last30 = 'last_30',
}

export interface PresetRangeProps {
  preset: PeriodPreset
  today: string
  weekStartsOn: number
}

interface PresetAnchors {
  today: string
  week: string
  month: string
}

/** Rejestr: gotowy okres → jego zakres dat liczony od dziś, początku tygodnia i miesiąca. */
const presetRanges: Record<
  PeriodPreset,
  (anchors: PresetAnchors) => ReportRange
> = {
  [PeriodPreset.ThisWeek]: ({ week }) => ({
    from: week,
    to: addDays({ value: week, days: 6 }),
  }),
  [PeriodPreset.LastWeek]: ({ week }) => ({
    from: addDays({ value: week, days: -7 }),
    to: addDays({ value: week, days: -1 }),
  }),
  [PeriodPreset.ThisMonth]: ({ month }) => ({
    from: month,
    to: addDays({ value: nextMonth({ first: month }), days: -1 }),
  }),
  [PeriodPreset.LastMonth]: ({ month }) => ({
    from: previousMonth({ first: month }),
    to: addDays({ value: month, days: -1 }),
  }),
  [PeriodPreset.Last30]: ({ today }) => ({
    from: addDays({ value: today, days: -29 }),
    to: today,
  }),
}

export function presetRange(props: PresetRangeProps): ReportRange {
  const { preset, today, weekStartsOn } = props

  const week = startOfWeek({ value: today, weekStartsOn })
  const month = `${today.slice(0, 8)}01`

  return presetRanges[preset]({ today, week, month })
}

interface NextMonthProps {
  first: string
}

function nextMonth(props: NextMonthProps) {
  const { first } = props

  const [year, month] = first.split('-').map(Number)

  const isDecember = month === 12

  const firstOfNextMonth = isDecember
    ? `${year! + 1}-01-01`
    : `${year}-${String(month! + 1).padStart(2, '0')}-01`

  return firstOfNextMonth
}

interface PreviousMonthProps {
  first: string
}

function previousMonth(props: PreviousMonthProps) {
  const { first } = props

  const [year, month] = first.split('-').map(Number)

  const isJanuary = month === 1

  const firstOfPreviousMonth = isJanuary
    ? `${year! - 1}-12-01`
    : `${year}-${String(month! - 1).padStart(2, '0')}-01`

  return firstOfPreviousMonth
}

export const REPORT_PRESETS: ReadonlyArray<PeriodPreset> = [
  PeriodPreset.ThisWeek,
  PeriodPreset.LastWeek,
  PeriodPreset.ThisMonth,
  PeriodPreset.LastMonth,
  PeriodPreset.Last30,
]

/** Własny zakres dat wybrany w kalendarzu (poza gotowymi okresami). */
export enum CustomPeriod {
  Custom = 'custom',
}

/** Okres raportu: sprint, gotowy zakres kalendarza albo własne daty. */
export type ReportPeriod = `sprint:${string}` | PeriodPreset | CustomPeriod

export interface SprintPeriodProps {
  sprintId: string
}

/** Okres raportu dla jednego sprintu (`sprint:<id>`). */
export const sprintPeriod = (props: SprintPeriodProps): ReportPeriod => {
  const { sprintId } = props

  return `sprint:${sprintId}`
}

export interface ReportRangeOptions {
  period: ReportPeriod
  sprint: DateSpan | undefined
  custom: ReportRange
  today: string
  weekStartsOn: number
  oldest: string | null
}

export interface ReportRangeProps {
  options: ReportRangeOptions
}

/**
 * Daty raportu dla wybranego okresu, przycięte do historii planu (`oldest`, null = bez
 * limitu). `clamped` mówi, że część okresu jest poza planem (pokazujemy wtedy informację).
 */
export function reportRange(props: ReportRangeProps): ClampedRange {
  const { options } = props

  const { period, sprint, oldest } = options
  const isCustom = period === CustomPeriod.Custom

  const requested: ReportRange = sprint
    ? { from: sprint.startsOn, to: sprint.endsOn }
    : isCustom
      ? options.custom
      : presetRange({
          preset: period as PeriodPreset,
          today: options.today,
          weekStartsOn: options.weekStartsOn,
        })
  const clamped = oldest !== null && requested.from < oldest

  const range = clamped ? { ...requested, from: oldest } : requested

  return {
    range,
    clamped,
  }
}

export interface IsValidRangeProps {
  range: ReportRange
}

/** Zakres jest poprawny, gdy obie daty istnieją, `from` ≤ `to` i nie przekracza roku. */
export function isValidRange(props: IsValidRangeProps) {
  const { range } = props

  const isInvalidRange =
    !isValidDate({ value: range.from }) || !isValidDate({ value: range.to })
  if (isInvalidRange) {
    return false
  }

  const days = diffDays({ from: range.from, to: range.to })

  return days >= 0 && days <= 366
}

// ---------- Eksport ----------

export interface ReportCsvLabels {
  head: ReadonlyArray<string>
  typeName: (id: string) => string
  projectName: (id: string | null) => string
}

export interface ReportCsvProps {
  rows: ReadonlyArray<TaskRow>
  labels: ReportCsvLabels
}

/** CSV raportu: separator przecinek, czas w minutach i godzinach dziesiętnych (do faktur i arkuszy). */
export function reportCsv(props: ReportCsvProps): string {
  const { rows, labels } = props

  return toCsv({
    rows: [
      labels.head,
      ...rows.map((taskRow) => {
        const taskRowEstimateMinutes = taskRow.estimateMinutes
        const noEstimateMinutes = taskRowEstimateMinutes === null

        const taskRowMinutes = taskRow.minutes
        const estimateMinutesItem = noEstimateMinutes
          ? ''
          : taskRowMinutes - taskRowEstimateMinutes

        return [
          taskRow.title,
          taskRow.taskKey ?? '',
          taskRow.link ?? '',
          labels.typeName(taskRow.taskTypeId),
          labels.projectName(taskRow.projectId),
          taskRow.storyPoints ?? '',
          taskRowMinutes,
          (taskRowMinutes / 60).toFixed(2),
          taskRow.sessions,
          taskRow.days,
          taskRow.first,
          taskRow.last,
          taskRow.overtimeMinutes,
          (taskRow.overtimeMinutes / 60).toFixed(2),
          taskRow.overtimeNotes.join(' | '),
          taskRowEstimateMinutes ?? '',
          estimateMinutesItem,
          taskRow.extensionMinutes,
          taskRow.extensionNotes.join(' | '),
        ]
      }),
    ],
  })
}
