import type { SprintTimeGoal } from '#/features/sprints/data/dto'
import { parseDuration } from '#/features/time-entries/domain/entries'

/** Wiersz formularza: rodzaj pracy i czas wpisany po ludzku („6h”, „1h 30m”, „90”). */
export interface GoalDraft {
  key: string
  taskTypeId: string
  time: string
}

export interface GoalDraftsProps {
  goals: ReadonlyArray<SprintTimeGoal>
  minutesLabel: (minutes: number) => string
}

export const goalDrafts = (props: GoalDraftsProps): Array<GoalDraft> => {
  const { goals, minutesLabel } = props

  return goals.map((sprintTimeGoal) => ({
    key: crypto.randomUUID(),
    taskTypeId: sprintTimeGoal.taskTypeId,
    time: minutesLabel(sprintTimeGoal.minutes),
  }))
}

export interface GoalsFromDraftsProps {
  rows: ReadonlyArray<GoalDraft>
}

/** Cele do zapisu albo null, gdy któryś wiersz jest niepoprawny. */
export function goalsFromDrafts(
  props: GoalsFromDraftsProps,
): Array<SprintTimeGoal> | null {
  const { rows } = props

  const goals = rows.map((goalDraft) => ({
    taskTypeId: goalDraft.taskTypeId,
    minutes: parseDuration({ raw: goalDraft.time }) ?? 0,
  }))

  const allGoals = goals.every((goal) => goal.taskTypeId && goal.minutes > 0)

  const completeGoals = allGoals ? goals : null

  return completeGoals
}
