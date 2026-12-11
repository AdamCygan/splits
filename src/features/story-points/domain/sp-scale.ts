import type { SpScaleStep } from '#/features/story-points/data/dto'

/** Rodzaj błędu w skali story points. */
export enum ScaleIssueCode {
  Empty = 'empty',
  TooMany = 'too_many',
  PointsRange = 'points_range',
  MinutesRange = 'minutes_range',
  DuplicatePoints = 'duplicate_points',
  NotIncreasing = 'not_increasing',
}

export type ScaleStepDraft = Omit<SpScaleStep, 'id'>

export const SCALE_LIMITS = {
  minPoints: 0.5,
  maxPoints: 100,
  maxMinutes: 100_000,
  maxSteps: 20,
} as const

/** Gotowe skale story points do wyboru w ustawieniach. */
export enum ScalePreset {
  Fibonacci = 'fibonacci',
  Linear = 'linear',
  Doubling = 'doubling',
}

export const SCALE_PRESETS = Object.values(ScalePreset)

export const scalePresets: Readonly<
  Record<ScalePreset, ReadonlyArray<ScaleStepDraft>>
> = {
  [ScalePreset.Fibonacci]: [
    { points: 0.5, maxMinutes: 30 },
    { points: 1, maxMinutes: 60 },
    { points: 2, maxMinutes: 120 },
    { points: 3, maxMinutes: 240 },
    { points: 5, maxMinutes: 480 },
    { points: 8, maxMinutes: 960 },
    { points: 13, maxMinutes: 1920 },
  ],
  [ScalePreset.Linear]: [
    { points: 1, maxMinutes: 60 },
    { points: 2, maxMinutes: 120 },
    { points: 3, maxMinutes: 180 },
    { points: 4, maxMinutes: 240 },
    { points: 5, maxMinutes: 300 },
    { points: 6, maxMinutes: 360 },
    { points: 8, maxMinutes: 480 },
  ],
  [ScalePreset.Doubling]: [
    { points: 1, maxMinutes: 60 },
    { points: 2, maxMinutes: 120 },
    { points: 4, maxMinutes: 240 },
    { points: 8, maxMinutes: 480 },
    { points: 16, maxMinutes: 960 },
  ],
}

export interface EmptyScaleIssue {
  code: ScaleIssueCode.Empty
}

export interface TooManyScaleIssue {
  code: ScaleIssueCode.TooMany
}

export interface PointsRangeScaleIssue {
  code: ScaleIssueCode.PointsRange
  index: number
}

export interface MinutesRangeScaleIssue {
  code: ScaleIssueCode.MinutesRange
  index: number
}

export interface DuplicatePointsScaleIssue {
  code: ScaleIssueCode.DuplicatePoints
  index: number
}

export interface NotIncreasingScaleIssue {
  code: ScaleIssueCode.NotIncreasing
  index: number
}

export type ScaleIssue =
  | EmptyScaleIssue
  | TooManyScaleIssue
  | PointsRangeScaleIssue
  | MinutesRangeScaleIssue
  | DuplicatePointsScaleIssue
  | NotIncreasingScaleIssue

export interface ValidateScaleProps {
  steps: ReadonlyArray<ScaleStepDraft>
}

/**
 * Reguły skali: wartości SP unikalne, limity czasu rosną razem z SP.
 * Indeksy to pozycje w przekazanej tablicy (formularz pokazuje błąd przy właściwym wierszu).
 */
export function validateScale(props: ValidateScaleProps): Array<ScaleIssue> {
  const { steps } = props

  const isEmptyScale = steps.length === 0
  if (isEmptyScale) {
    return [{ code: ScaleIssueCode.Empty }]
  }

  const hasTooManySteps = steps.length > SCALE_LIMITS.maxSteps
  if (hasTooManySteps) {
    return [{ code: ScaleIssueCode.TooMany }]
  }

  const issues: Array<ScaleIssue> = []

  steps.forEach((scaleStepDraft, index) => {
    const isInvalidPoints =
      !(
        scaleStepDraft.points >= SCALE_LIMITS.minPoints &&
        scaleStepDraft.points <= SCALE_LIMITS.maxPoints
      ) || Math.round(scaleStepDraft.points * 10) !== scaleStepDraft.points * 10
    if (isInvalidPoints) {
      issues.push({ code: ScaleIssueCode.PointsRange, index })
    }

    const isInvalidMinutes = !(
      Number.isInteger(scaleStepDraft.maxMinutes) &&
      scaleStepDraft.maxMinutes >= 1 &&
      scaleStepDraft.maxMinutes <= SCALE_LIMITS.maxMinutes
    )
    if (isInvalidMinutes) {
      issues.push({ code: ScaleIssueCode.MinutesRange, index })
    }

    const isDuplicatePoints =
      steps.findIndex(
        (otherStep) => otherStep.points === scaleStepDraft.points,
      ) !== index
    if (isDuplicatePoints) {
      issues.push({ code: ScaleIssueCode.DuplicatePoints, index })
    }
  })
  const sorted = [...steps]
    .map((scaleStepDraft, index) => ({ ...scaleStepDraft, index }))
    .sort((left, right) => left.points - right.points)

  for (let index = 1; index < sorted.length; index++) {
    const isNotIncreasing =
      sorted[index]!.maxMinutes <= sorted[index - 1]!.maxMinutes
    if (isNotIncreasing) {
      issues.push({
        code: ScaleIssueCode.NotIncreasing,
        index: sorted[index]!.index,
      })
    }
  }

  return issues
}

export interface SortScaleProps<T extends ScaleStepDraft> {
  steps: ReadonlyArray<T>
}

export function sortScale<T extends ScaleStepDraft>(
  props: SortScaleProps<T>,
): Array<T> {
  const { steps } = props

  return [...steps].sort((left, right) => left.points - right.points)
}

export interface RangeForProps {
  steps: ReadonlyArray<ScaleStepDraft>
  points: number
}

/** Przedział czasu dla wartości SP: od limitu poprzedniej wartości do własnego limitu. */
export function rangeFor(props: RangeForProps) {
  const { steps, points } = props

  const sorted = sortScale({ steps })
  const index = sorted.findIndex(
    (scaleStepDraft) => scaleStepDraft.points === points,
  )
  const isUnknownPoints = index < 0
  if (isUnknownPoints) {
    return null
  }

  const noIndex = index === 0

  const min = noIndex ? 0 : sorted[index - 1]!.maxMinutes

  return {
    min,
    max: sorted[index]!.maxMinutes,
  }
}

export interface SuggestPointsProps {
  steps: ReadonlyArray<ScaleStepDraft>
  minutes: number
}

/** Podpowiedź SP dla czasu: najmniejsza wartość, której limit mieści ten czas. */
export function suggestPoints(props: SuggestPointsProps) {
  const { steps, minutes } = props

  return (
    sortScale({ steps }).find(
      (scaleStepDraft) => minutes <= scaleStepDraft.maxMinutes,
    )?.points ?? null
  )
}

export interface TaskBudgetProps {
  storyPoints: number | null
  estimateMinutes: number | null
  scale: ReadonlyArray<Pick<ScaleStepDraft, 'points' | 'maxMinutes'>>
}

/**
 * Budżet czasu zadania: własna estymata, a bez niej górny limit czasu dla tych SP w skali
 * (np. 5 SP = do 8 h). null = bez SP i bez estymaty albo SP spoza skali.
 */
export function taskBudget(props: TaskBudgetProps): number | null {
  const { storyPoints, estimateMinutes, scale } = props

  const hasEstimate = estimateMinutes !== null
  if (hasEstimate) {
    return estimateMinutes
  }

  const isUnestimated = storyPoints === null
  if (isUnestimated) {
    return null
  }

  return scale.find((step) => step.points === storyPoints)?.maxMinutes ?? null
}

export interface EarnedPointsProps {
  storyPoints: number
  workedMinutes: number
  budgetMinutes: number
}

/**
 * Ile SP „zrobił” przepracowany czas: część budżetu przeliczona na punkty (z dokładnością
 * do 0,1), najwyżej pełne SP zadania. 3 h z 8 h przy 5 SP = 1,9 SP.
 */
export function earnedPoints(props: EarnedPointsProps): number {
  const { storyPoints, workedMinutes, budgetMinutes } = props

  const hasNoBudget = budgetMinutes <= 0
  if (hasNoBudget) {
    return 0
  }

  const share = Math.min(1, workedMinutes / budgetMinutes)

  return Math.round(storyPoints * share * 10) / 10
}

/** Zadanie z jednego dnia: jego SP i czas przepracowany tego dnia. */
export interface DayTask {
  storyPoints: number | null
  minutes: number
}

export interface DayPointsProps {
  tasks: ReadonlyArray<DayTask>
  scale: ReadonlyArray<ScaleStepDraft>
}

/**
 * SP zrobione w ciągu dnia: czas spędzony tego dnia nad każdym zadaniem przeliczony skalą
 * (1,5 h przy Fibonaccim = 2 SP), najwyżej tyle, ile SP ma całe zadanie. Dwa zadania po 5 SP,
 * każde po 1,5 h, dają 4 SP, a nie 10. Zadania bez SP (spotkania) się nie liczą; bez skali
 * zostają SP zadań.
 */
export function dayPoints(props: DayPointsProps): number {
  const { tasks, scale } = props

  const total = tasks.reduce((sum, task) => {
    const { storyPoints, minutes } = task
    const isCounted = storyPoints !== null && minutes > 0
    if (!isCounted) {
      return sum
    }

    const byTime = suggestPoints({ steps: scale, minutes }) ?? storyPoints

    return sum + Math.min(byTime, storyPoints)
  }, 0)

  return Math.round(total * 10) / 10
}
