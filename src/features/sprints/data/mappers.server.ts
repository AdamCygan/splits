import type { Sprint, SprintCadence } from '#/features/sprints/data/dto'
import type * as schema from '#/server/db/schema'

export interface ToCadenceProps {
  sprintCadenceRow: typeof schema.sprintCadences.$inferSelect | undefined
}

export const toCadence = (props: ToCadenceProps): SprintCadence | null => {
  const { sprintCadenceRow } = props

  const cadence = sprintCadenceRow
    ? {
        lengthDays: sprintCadenceRow.lengthDays,
        anchorDate: sprintCadenceRow.anchorDate,
        namePattern: sprintCadenceRow.namePattern,
        autoCreate: sprintCadenceRow.autoCreate,
      }
    : null

  return cadence
}

export const toSprint = (
  sprintRow: typeof schema.sprints.$inferSelect,
): Sprint => ({
  id: sprintRow.id,
  number: sprintRow.number,
  name: sprintRow.name,
  goal: sprintRow.goal,
  startsOn: sprintRow.startsOn,
  endsOn: sprintRow.endsOn,
  capacityStoryPoints: sprintRow.capacityStoryPoints,
  timeGoals: sprintRow.timeGoals,
  fromCadence: sprintRow.fromCadence,
})
