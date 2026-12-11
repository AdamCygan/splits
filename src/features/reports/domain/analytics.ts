import type { TaskType } from '#/features/task-types/data/dto'
import type { TimeEntry } from '#/features/time-entries/data/dto'
import { addDays, diffDays, weekday } from '#/shared/domain/dates'
import { toMinutes } from '#/features/time-entries/domain/entries'
import type { TaskRow } from './report'
import { WorkKind } from '#/features/task-types/domain/work-types'
import { ChartUnit } from '#/features/reports/domain/charts'

export interface TimeBuckets {
  unit: ChartUnit
  buckets: Array<TimeBucket>
}

export interface HourHeatmap {
  cells: Array<Array<number>>
  max: number
  firstHour: number
  lastHour: number
}

/**
 * Kolejność warstw w wykresach wg rodzaju pracy: dobrana walidatorem palety tak, żeby
 * sąsiednie kolory były jak najłatwiejsze do odróżnienia (także przy daltonizmie).
 * Spotkania (szary) idą na górę, gdzie mają tylko jednego sąsiada.
 */
const KIND_ORDER: ReadonlyArray<WorkKind> = [
  WorkKind.Task,
  WorkKind.PairProgramming,
  WorkKind.Custom,
  WorkKind.AdditionalWork,
  WorkKind.CodeReview,
  WorkKind.Meeting,
]

export interface StackOrderProps<
  T extends Pick<TaskType, 'kind' | 'sortOrder'>,
> {
  types: ReadonlyArray<T>
}

export interface RankProps {
  key: string
}

export function stackOrder<T extends Pick<TaskType, 'kind' | 'sortOrder'>>(
  props: StackOrderProps<T>,
): Array<T> {
  const { types } = props

  const rank = (props: RankProps) => {
    const { key } = props

    const index = KIND_ORDER.indexOf(key as (typeof KIND_ORDER)[number])

    const isUnknownKind = index === -1

    const kindRank = isUnknownKind ? KIND_ORDER.indexOf(WorkKind.Custom) : index

    return kindRank
  }

  return [...types].sort(
    (left, right) =>
      rank({ key: left.kind }) - rank({ key: right.kind }) ||
      left.sortOrder - right.sortOrder,
  )
}

export interface TimeBucket {
  /** Pierwszy dzień kubełka (dzień albo poniedziałek tygodnia). */
  from: string
  to: string
  minutes: number
  byType: Record<string, number>
}

interface MondayOfProps {
  date: string
}

/** Poniedziałek tygodnia, w którym jest `date`. */
const mondayOf = (props: MondayOfProps) => {
  const { date } = props

  return addDays({ value: date, days: -((weekday({ value: date }) + 6) % 7) })
}

export interface TimeBucketsProps {
  entries: ReadonlyArray<
    Pick<TimeEntry, 'workDate' | 'taskTypeId' | 'durationMinutes'>
  >
  from: string
  to: string
}

/**
 * Czas w okresie podzielony na dni (do 31 dni) albo tygodnie (dłuższe okresy),
 * z rozbiciem na typy pracy. Puste dni też są kubełkami, żeby oś czasu była ciągła.
 */
export function timeBuckets(props: TimeBucketsProps): TimeBuckets {
  const { entries, from, to } = props

  const days = diffDays({ from, to }) + 1
  const isLongerThanMonth = days > 31

  const unit = isLongerThanMonth ? ChartUnit.Week : ChartUnit.Day
  const buckets: Array<TimeBucket> = []
  const isWeek = unit === ChartUnit.Week

  const start = isWeek ? mondayOf({ date: from }) : from
  const stepDays = isWeek ? 7 : 1

  for (
    let index = start;
    index <= to;
    index = addDays({ value: index, days: stepDays })
  ) {
    const end = isWeek ? addDays({ value: index, days: 6 }) : index

    const passesRangeEnd = end > to

    const smallerTo = passesRangeEnd ? to : end

    buckets.push({
      from: index,
      to: smallerTo,
      minutes: 0,
      byType: {},
    })
  }

  for (const part of entries) {
    const key = isWeek ? mondayOf({ date: part.workDate }) : part.workDate
    const bucket = buckets.find((timeBucket) => timeBucket.from === key)
    if (!bucket) {
      continue
    }

    bucket.minutes += part.durationMinutes
    bucket.byType[part.taskTypeId] =
      (bucket.byType[part.taskTypeId] ?? 0) + part.durationMinutes
  }

  return { unit, buckets }
}

export interface HourHeatmapProps {
  entries: ReadonlyArray<Pick<TimeEntry, 'workDate' | 'startTime' | 'endTime'>>
}

/**
 * Kiedy pracujesz: minuty w siatce dzień tygodnia (0 = poniedziałek) × godzina.
 * Liczą się tylko wpisy z godzinami od–do, rozłożone na pełne godziny, w które wpadają.
 */
export function hourHeatmap(props: HourHeatmapProps): HourHeatmap {
  const { entries } = props

  const cells = Array.from({ length: 7 }, () => Array<number>(24).fill(0))

  for (const part of entries) {
    const { startTime, endTime } = part
    const hasNoTimes = !startTime || !endTime
    if (hasNoTimes) {
      continue
    }

    const day = (weekday({ value: part.workDate }) + 6) % 7
    const start = toMinutes({ time: startTime })
    const end = toMinutes({ time: endTime })

    const lastHour = Math.min(23, Math.ceil(end / 60) - 1)

    for (let index = Math.floor(start / 60); index <= lastHour; index++) {
      const overlap =
        Math.min(end, (index + 1) * 60) - Math.max(start, index * 60)
      const overlaps = overlap > 0
      if (overlaps) {
        cells[day]![index]! += overlap
      }
    }
  }

  const used = cells.flatMap((row) =>
    row.flatMap((minutes, hour) => {
      const hasMinutes = minutes > 0

      const hours = hasMinutes ? [hour] : []

      return hours
    }),
  )

  const max = Math.max(0, ...cells.flat())
  const firstHour = used.length ? Math.min(...used) : 8
  const lastHour = used.length ? Math.max(...used) : 17

  return {
    cells,
    max,
    firstHour,
    lastHour,
  }
}

export interface EstimateMiss {
  key: string
  title: string
  estimate: number
  minutes: number
  /** Dodatnie = dłużej niż estymata. */
  diff: number
}

export interface EstimateMissesProps {
  rows: ReadonlyArray<
    Pick<TaskRow, 'key' | 'title' | 'minutes' | 'estimateMinutes'>
  >
  limit?: number
}

/** Zadania z estymatą, od największego rozjazdu (ponad albo poniżej). */
export function estimateMisses(
  props: EstimateMissesProps,
): Array<EstimateMiss> {
  const { rows, limit = 8 } = props

  return rows
    .flatMap((row) => {
      const estimateMinutes = row.estimateMinutes
      const noEstimateMinutes = estimateMinutes === null

      const rowMinutes = row.minutes
      const estimateRows = noEstimateMinutes
        ? []
        : [
            {
              key: row.key,
              title: row.title,
              estimate: estimateMinutes,
              minutes: rowMinutes,
              diff: rowMinutes - estimateMinutes,
            },
          ]

      return estimateRows
    })
    .sort((left, right) => Math.abs(right.diff) - Math.abs(left.diff))
    .slice(0, limit)
}

export interface HourTicksProps {
  maxMinutes: number
}

/** „Ładne” wartości osi Y w godzinach: 0 i 3–4 równe kroki do co najmniej `max` minut. */
export function hourTicks(props: HourTicksProps): Array<number> {
  const { maxMinutes } = props

  const hours = Math.max(1, maxMinutes / 60)
  const step =
    [1, 2, 4, 5, 8, 10, 20, 25, 40, 50, 100].find(
      (seconds) => hours / seconds <= 4,
    ) ?? Math.ceil(hours / 4)
  const top = Math.ceil(hours / step) * step

  return Array.from(
    { length: top / step + 1 },
    (_unused, index) => index * step * 60,
  )
}
