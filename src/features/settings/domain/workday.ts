import type { UserSettings } from '#/features/settings/data/dto'
import { percentOf } from '#/shared/domain/numbers'
import type { TaskType } from '#/features/task-types/data/dto'
import type { TimeEntry } from '#/features/time-entries/data/dto'
import { addDays } from '#/shared/domain/dates'
import { groupTasks } from '#/features/reports/domain/report'
import { dayPoints } from '#/features/story-points/domain/sp-scale'
import type { ScaleStepDraft } from '#/features/story-points/domain/sp-scale'

export interface ClampWorkDateProps {
  date: string | undefined
  today: string
  minDate: string | null
}

/**
 * Dzień, który pokazuje strona Dziś: z adresu, ale nie z przyszłości i nie starszy niż
 * pozwala plan (Free: ostatnie `historyDays` dni). `minDate` null = bez limitu.
 */
export function clampWorkDate(props: ClampWorkDateProps) {
  const { date, today, minDate } = props

  const isUnknownOrFuture = !date || date > today
  if (isUnknownOrFuture) {
    return today
  }

  const isBeforeMinDate = minDate !== null && date < minDate

  const clampedDate = isBeforeMinDate ? minDate : date

  return clampedDate
}

export interface HistoryStartProps {
  today: string
  historyDays: number | null
}

/** Najstarszy dzień do dopisania wpisów przy limicie historii (null = bez limitu). */
export const historyStart = (props: HistoryStartProps) => {
  const { today, historyDays } = props

  const noHistoryDays = historyDays === null

  const startDate = noHistoryDays
    ? null
    : addDays({ value: today, days: -(historyDays - 1) })

  return startDate
}

export interface DayTotalsProps {
  entries: ReadonlyArray<TimeEntry>
  types: ReadonlyArray<TaskType>
  targetMinutes: number
  scale?: ReadonlyArray<ScaleStepDraft>
}

/**
 * Liczby nad listą dnia: czas, SP zrobione tego dnia (czas każdego zadania przeliczony skalą,
 * najwyżej SP zadania), wpisy i postęp do celu.
 */
export function dayTotals(props: DayTotalsProps) {
  const { entries, types, targetMinutes, scale = [] } = props

  const minutes = entries.reduce(
    (sum, timeEntry) => sum + timeEntry.durationMinutes,
    0,
  )

  const storyPoints = dayPoints({
    tasks: groupTasks({ entries, types }),
    scale,
  })
  const progress = percentOf({
    part: minutes,
    total: targetMinutes,
    limit: true,
  })

  return {
    minutes,
    storyPoints,
    entries: entries.length,
    targetMinutes,
    /** Procent celu dnia (0–100); 0, gdy cel jest wyłączony. */
    progress,
  }
}

/** Pola dnia pracy, które należą do przestrzeni (reszta ustawień należy do konta). */
export const WORKSPACE_DAY_FIELDS = [
  'workdayTargetMinutes',
  'workingDays',
  'timeRoundingMinutes',
  'breakMinutes',
  'trackWorkTime',
  'workStart',
  'workEnd',
  'summaryTemplate',
] as const satisfies ReadonlyArray<keyof UserSettings>

export interface WorkdayChangedProps {
  before: UserSettings
  after: UserSettings
}

/** Czy zapis zmienia coś w dniu pracy przestrzeni (wtedy pytamy, gdzie zastosować). */
export function workdayChanged(props: WorkdayChangedProps) {
  const { before, after } = props

  return WORKSPACE_DAY_FIELDS.some(
    (field) => JSON.stringify(before[field]) !== JSON.stringify(after[field]),
  )
}
