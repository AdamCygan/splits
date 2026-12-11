import type { SpScaleStep } from '#/features/story-points/data/dto'
import type { Sprint, SprintTimeGoal } from '#/features/sprints/data/dto'
import type { TaskType } from '#/features/task-types/data/dto'
import type { TimeEntry } from '#/features/time-entries/data/dto'
import { diffDays } from '#/shared/domain/dates'
import { byType, groupTasks, totalsOf } from '#/features/reports/domain/report'
import type { TaskRow, TypeRow } from '#/features/reports/domain/report'
import { rangeFor } from '#/features/story-points/domain/sp-scale'

/** Skąd pochodzi limit czasu zadania: własna estymata albo skala story points. */
export enum EstimateSource {
  Estimate = 'estimate',
  Scale = 'scale',
}

export interface TaskEstimate {
  status: EstimateStatus
  min: number
  max: number
  overBy: number
  source: EstimateSource.Estimate | EstimateSource.Scale
}

export interface SprintStats {
  sprint: Sprint
  minutes: number
  /** Nadgodziny w sprincie (część `minutes`). */
  overtimeMinutes: number
  storyPoints: number
  tasks: number
  /** Średni czas na 1 SP (tylko zadania z SP); null = brak takich zadań. */
  minutesPerSp: number | null
  types: Array<TypeRow>
}

export interface SprintStatsProps {
  sprint: Sprint
  entries: ReadonlyArray<TimeEntry>
  types: ReadonlyArray<Pick<TaskType, 'id' | 'storyPointsRequirement'>>
}

/** Liczby jednego sprintu z wpisów, których dzień mieści się w jego datach. */
export function sprintStats(props: SprintStatsProps): SprintStats {
  const { sprint, entries, types } = props

  const own = entries.filter((timeEntry) => {
    const isInSprint =
      timeEntry.workDate >= sprint.startsOn &&
      timeEntry.workDate <= sprint.endsOn

    return isInSprint
  })
  const rows = groupTasks({ entries: own, types })
  const totals = totalsOf({ rows })

  const typesValue = byType({ rows, typeOrder: types.map((type) => type.id) })

  return {
    sprint,
    minutes: totals.minutes,
    overtimeMinutes: totals.overtimeMinutes,
    storyPoints: totals.storyPoints,
    tasks: totals.tasks,
    minutesPerSp: totals.minutesPerSp,
    types: typesValue,
  }
}

export interface AverageMinutesPerSpProps {
  stats: ReadonlyArray<Pick<SprintStats, 'minutesPerSp' | 'storyPoints'>>
}

/**
 * Średni czas na 1 SP z kilku sprintów, ważony liczbą SP (sprint z 30 SP waży więcej niż z 3).
 * Liczone z czasu zadań, które mają SP: spotkania i review bez SP nie zawyżają wyniku.
 */
export function averageMinutesPerSp(
  props: AverageMinutesPerSpProps,
): number | null {
  const { stats } = props

  const withSp = stats.filter((stat) => {
    const hasMinutesPerSpAndHasStoryPoints =
      stat.minutesPerSp !== null && stat.storyPoints > 0

    return hasMinutesPerSpAndHasStoryPoints
  })
  const points = withSp.reduce((sum, sprint) => sum + sprint.storyPoints, 0)
  const hasNoPoints = points === 0
  if (hasNoPoints) {
    return null
  }

  return Math.round(
    withSp.reduce(
      (sum, sprint) => sum + sprint.minutesPerSp! * sprint.storyPoints,
      0,
    ) / points,
  )
}

export interface SprintDayProps {
  sprint: Pick<Sprint, 'startsOn' | 'endsOn'>
  today: string
}

/** Który dzień sprintu jest dziś (1 = pierwszy) i ile ma dni; po sprincie day = total. */
export function sprintDay(props: SprintDayProps) {
  const { sprint, today } = props

  const total = diffDays({ from: sprint.startsOn, to: sprint.endsOn }) + 1
  const day = Math.min(
    total,
    Math.max(1, diffDays({ from: sprint.startsOn, to: today }) + 1),
  )

  return { day, total }
}

export enum EstimateStatus {
  Under = 'under',
  Within = 'within',
  Over = 'over',
}

export interface EstimateOfProps {
  row: Pick<TaskRow, 'storyPoints' | 'minutes'> &
    Partial<Pick<TaskRow, 'estimateMinutes'>>
  scale: ReadonlyArray<Pick<SpScaleStep, 'points' | 'maxMinutes'>>
}

/**
 * Czy zadanie zmieściło się w wycenie. Własna estymata (podana przed pracą) ma pierwszeństwo:
 * powyżej niej = dłużej, poniżej 80% = szybciej. Bez estymaty: przedział czasu dla SP ze skali
 * w Ustawieniach. null = brak estymaty i SP albo SP spoza skali.
 */
export function estimateOf(props: EstimateOfProps): TaskEstimate | null {
  const { row, scale } = props

  const own = row.estimateMinutes ?? null
  const hasOwnStats = own !== null
  if (hasOwnStats) {
    const min = Math.floor(own * 0.8)
    const isMinutesOverOwn = row.minutes > own
    const isMinutesUnderMin = row.minutes < min

    const status: EstimateStatus = isMinutesOverOwn
      ? EstimateStatus.Over
      : isMinutesUnderMin
        ? EstimateStatus.Under
        : EstimateStatus.Within

    const overBy = Math.max(0, row.minutes - own)

    return {
      status,
      min,
      max: own,
      overBy,
      source: EstimateSource.Estimate,
    }
  }

  const { storyPoints } = row
  const isUnestimated = storyPoints === null
  if (isUnestimated) {
    return null
  }

  const range = rangeFor({ steps: scale, points: storyPoints })
  if (!range) {
    return null
  }

  const isMinutesOverMax = row.minutes > range.max
  const isMinutesAtMostMin = row.minutes <= range.min

  const status: EstimateStatus = isMinutesOverMax
    ? EstimateStatus.Over
    : isMinutesAtMostMin
      ? EstimateStatus.Under
      : EstimateStatus.Within

  const overBy = Math.max(0, row.minutes - range.max)

  return {
    status,
    ...range,
    overBy,
    source: EstimateSource.Scale,
  }
}

/** Tempo celu: zrobione, w planie albo z opóźnieniem. */
export enum GoalPace {
  Done = 'done',
  OnTrack = 'onTrack',
  Behind = 'behind',
}

export interface GoalProgress {
  taskTypeId: string
  goal: number
  minutes: number
  left: number
  /** Ile powinno już być przy równym tempie (do `day` z `total` dni sprintu). */
  expected: number
  status: GoalPace
}

export interface TimeGoalProgressProps {
  goals: ReadonlyArray<SprintTimeGoal>
  types: ReadonlyArray<Pick<TypeRow, 'taskTypeId' | 'minutes'>>
  day: number
  total: number
}

/**
 * Postęp celów czasowych sprintu: przepracowany czas danego rodzaju pracy względem celu
 * i tempa (cel rozłożony równo na dni sprintu). Mniej niż 90% oczekiwanego = „w tyle”.
 */
export function timeGoalProgress(
  props: TimeGoalProgressProps,
): Array<GoalProgress> {
  const { goals, types, day, total } = props

  return goals.map((sprintTimeGoal) => {
    const minutes =
      types.find((type) => type.taskTypeId === sprintTimeGoal.taskTypeId)
        ?.minutes ?? 0
    const expected = Math.round(
      (sprintTimeGoal.minutes * day) / Math.max(1, total),
    )

    const left = Math.max(0, sprintTimeGoal.minutes - minutes)
    const reachedGoal = minutes >= sprintTimeGoal.minutes
    const isNearGoal = minutes >= expected * 0.9

    const statusValue = reachedGoal
      ? GoalPace.Done
      : isNearGoal
        ? GoalPace.OnTrack
        : GoalPace.Behind

    return {
      taskTypeId: sprintTimeGoal.taskTypeId,
      goal: sprintTimeGoal.minutes,
      minutes,
      left,
      expected,
      status: statusValue,
    }
  })
}
