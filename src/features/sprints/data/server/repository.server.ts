import { inScope, owner } from '#/server/db/scope'
import type { Scope } from '#/server/db/scope'
import { and, asc, eq, gte, ne } from 'drizzle-orm'
import { todayIn } from '#/shared/domain/dates'
import {
  missingCadenceSprints,
  rangesOverlap,
} from '#/features/sprints/domain/sprints'
import type { DateSpan } from '#/features/sprints/domain/sprints'
import { database } from '#/server/db/client'
import type { Tx } from '#/server/db/client'
import * as schema from '#/server/db/schema'
import { ApiError, conflict, notFound } from '#/server/http/errors'
import type { z } from 'zod'
import type { cadenceInput, sprintInput } from './inputs.server'
import { toCadence, toSprint } from './mappers.server'
import { ErrorCode } from '#/shared/domain/error-code'
import { ErrorReason } from '#/shared/domain/error-reason'

interface UserTodayProps {
  transaction: Tx
  scope: Scope
}

async function userToday(props: UserTodayProps) {
  const { transaction, scope } = props

  const [userSetting] = await transaction
    .select({ timezone: schema.userSettings.timezone })
    .from(schema.userSettings)
    .where(eq(schema.userSettings.userId, scope.userId))

  return todayIn({ timeZone: userSetting?.timezone ?? 'UTC' })
}

export interface GetCadenceProps {
  transaction: Tx
  scope: Scope
}

export async function getCadence(props: GetCadenceProps) {
  const { transaction, scope } = props

  const [row] = await transaction
    .select()
    .from(schema.sprintCadences)
    .where(inScope({ table: schema.sprintCadences, scope }))

  return toCadence({ sprintCadenceRow: row })
}

interface ListSprintsProps {
  transaction: Tx
  scope: Scope
}

const listSprints = (props: ListSprintsProps) => {
  const { transaction, scope } = props

  return transaction
    .select()
    .from(schema.sprints)
    .where(inScope({ table: schema.sprints, scope }))
    .orderBy(asc(schema.sprints.startsOn))
}

export interface SyncCadenceSprintsProps {
  transaction: Tx
  scope: Scope
}

/** Dotwarza brakujące sprinty z kadencji (bieżący i następny), jak demo i job w tle. */
export async function syncCadenceSprints(props: SyncCadenceSprintsProps) {
  const { transaction, scope } = props

  const cadence = await getCadence({ transaction, scope })
  if (!cadence) {
    return
  }

  const existing = await listSprints({ transaction, scope })
  const missing = missingCadenceSprints({
    cadence,
    existing,
    today: await userToday({ transaction, scope }),
  })
  if (!missing.length) {
    return
  }

  // Nowe sprinty z kadencji dziedziczą cele czasowe po ostatnim sprincie (zwykle się powtarzają).
  const timeGoals = existing.at(-1)?.timeGoals ?? []

  await transaction.insert(schema.sprints).values(
    missing.map((missingSprint) => ({
      ...missingSprint,
      ...owner({ scope }),
      goal: null,
      fromCadence: true,
      timeGoals,
    })),
  )
}

interface GoalTypeRef {
  taskTypeId: string
}

interface AssertOwnTypesProps {
  transaction: Tx
  scope: Scope
  goals: ReadonlyArray<GoalTypeRef>
}

/** Cele czasowe mogą dotyczyć tylko własnych rodzajów pracy. */
async function assertOwnTypes(props: AssertOwnTypesProps) {
  const { transaction, scope, goals } = props

  const hasNoGoals = goals.length === 0
  if (hasNoGoals) {
    return
  }

  const own = await transaction
    .select({ id: schema.taskTypes.id })
    .from(schema.taskTypes)
    .where(inScope({ table: schema.taskTypes, scope }))
  const ids = new Set(own.map((ownedSprint) => ownedSprint.id))
  const hasForeignType = goals.some((goal) => !ids.has(goal.taskTypeId))
  if (hasForeignType) {
    throw new ApiError(
      ErrorReason.ValidationInvalid,
      ErrorCode.Validation,
      'timeGoals',
    )
  }
}

interface AssertNoOverlapProps {
  transaction: Tx
  scope: Scope
  range: DateSpan
  exceptId?: string
}

async function assertNoOverlap(props: AssertNoOverlapProps) {
  const { transaction, scope, range, exceptId } = props

  const isReversedRange = range.endsOn < range.startsOn
  if (isReversedRange) {
    throw new ApiError(ErrorReason.SprintDates, ErrorCode.Validation, 'endsOn')
  }

  const exceptIdFilter = exceptId ? ne(schema.sprints.id, exceptId) : undefined

  const others = await transaction
    .select()
    .from(schema.sprints)
    .where(and(inScope({ table: schema.sprints, scope }), exceptIdFilter))
  const overlapsOther = others.some((other) =>
    rangesOverlap({ span: other, other: range }),
  )
  if (overlapsOther) {
    throw conflict({ reason: ErrorReason.SprintOverlap, field: 'startsOn' })
  }
}

export type CadenceInput = z.infer<typeof cadenceInput>
export type SprintBody = z.infer<typeof sprintInput>

export interface SaveCadenceProps {
  scope: Scope
  input: CadenceInput
}

/**
 * Nowa kadencja zastępuje przyszłe sprinty z poprzedniej; przeszłe i ręczne zostają.
 * Brakujące sprinty z nowej kadencji powstają od razu.
 */
export async function saveCadence(props: SaveCadenceProps) {
  const { scope, input } = props

  return database.transaction(async (transaction) => {
    await transaction
      .insert(schema.sprintCadences)
      .values({ ...input, ...owner({ scope }) })
      .onConflictDoUpdate({
        target: schema.sprintCadences.workspaceId,
        set: input,
      })
    const today = await userToday({ transaction, scope })

    await transaction
      .delete(schema.sprints)
      .where(
        and(
          inScope({ table: schema.sprints, scope }),
          eq(schema.sprints.fromCadence, true),
          gte(schema.sprints.endsOn, today),
        ),
      )
    await transaction
      .update(schema.sprints)
      .set({ number: null })
      .where(
        and(
          inScope({ table: schema.sprints, scope }),
          eq(schema.sprints.fromCadence, true),
        ),
      )
    await syncCadenceSprints({ transaction, scope })

    return getCadence({ transaction, scope })
  })
}

export interface RemoveCadenceProps {
  scope: Scope
}

export async function removeCadence(props: RemoveCadenceProps) {
  const { scope } = props

  await database
    .delete(schema.sprintCadences)
    .where(inScope({ table: schema.sprintCadences, scope }))
}

export interface GetSprintsProps {
  scope: Scope
}

/** Sprinty konta od najwcześniejszego (najpierw dotworzone brakujące z kadencji). */
export async function getSprints(props: GetSprintsProps) {
  const { scope } = props

  const rows = await database.transaction(async (transaction) => {
    await syncCadenceSprints({ transaction, scope })

    return listSprints({ transaction, scope })
  })

  return rows.map(toSprint)
}

export interface CreateSprintProps {
  scope: Scope
  input: SprintBody
}

/** Nowy sprint ręczny (bez nakładania się dat, cele tylko dla własnych rodzajów pracy). */
export async function createSprint(props: CreateSprintProps) {
  const { scope, input } = props

  const row = await database.transaction(async (transaction) => {
    await assertNoOverlap({ transaction, scope, range: input })
    await assertOwnTypes({ transaction, scope, goals: input.timeGoals })
    const [created] = await transaction
      .insert(schema.sprints)
      .values({
        ...input,
        ...owner({ scope }),
        number: null,
        fromCadence: false,
      })
      .returning()

    return created!
  })

  return toSprint(row)
}

export interface UpdateSprintProps {
  scope: Scope
  id: string
  input: SprintBody
}

export async function updateSprint(props: UpdateSprintProps) {
  const { scope, id, input } = props

  const row = await database.transaction(async (transaction) => {
    await assertNoOverlap({ transaction, scope, range: input, exceptId: id })
    await assertOwnTypes({ transaction, scope, goals: input.timeGoals })
    const [updated] = await transaction
      .update(schema.sprints)
      .set(input)
      .where(
        and(
          eq(schema.sprints.id, id),
          inScope({ table: schema.sprints, scope }),
        ),
      )
      .returning()
    if (!updated) {
      throw notFound()
    }

    return updated
  })

  return toSprint(row)
}

export interface RemoveSprintProps {
  scope: Scope
  id: string
}

/** Usunięcie sprintu; sprintu z włączonej kadencji nie usuwamy (wróciłby przy odczycie). */
export async function removeSprint(props: RemoveSprintProps) {
  const { scope, id } = props

  await database.transaction(async (transaction) => {
    const [sprint] = await transaction
      .select()
      .from(schema.sprints)
      .where(
        and(
          eq(schema.sprints.id, id),
          inScope({ table: schema.sprints, scope }),
        ),
      )
    if (!sprint) {
      throw notFound()
    }

    const isAutoCreated =
      sprint.fromCadence &&
      (await getCadence({ transaction, scope }))?.autoCreate
    if (isAutoCreated) {
      throw conflict({ reason: ErrorReason.SprintCadenceDelete })
    }

    await transaction.delete(schema.sprints).where(eq(schema.sprints.id, id))
  })
}

export interface GetCadenceForProps {
  scope: Scope
}

/** Kadencja sprintów konta (null, gdy wyłączona). */
export const getCadenceFor = (props: GetCadenceForProps) => {
  const { scope } = props

  return getCadence({ transaction: database, scope })
}
