import { inScope, owner } from '#/server/db/scope'
import type { Scope } from '#/server/db/scope'
import { FREE_LIMITS, hasProAccess } from '#/features/billing/domain/plans'
import type { TaskTypeInput } from '#/features/task-types/data/dto'
import { database } from '#/server/db/client'
import type { Tx } from '#/server/db/client'
import { lowerName, nameKey } from '#/server/db/helpers'
import * as schema from '#/server/db/schema'
import { currentUser } from '#/features/account/data/server/repository.server'
import { ApiError, conflict, invalid, notFound } from '#/server/http/errors'
import { toTaskType } from './mappers.server'
import { and, asc, eq, isNull, ne, sql } from 'drizzle-orm'
import { ErrorCode } from '#/shared/domain/error-code'
import {
  WorkKind,
  FieldRequirement,
} from '#/features/task-types/domain/work-types'
import { ErrorReason } from '#/shared/domain/error-reason'

export interface OwnTaskTypeProps {
  transaction: Tx
  scope: Scope
  id: string
}

/** Rekord należy do użytkownika? (id spoza konta traktujemy jak nieistniejące). */
export async function ownTaskType(props: OwnTaskTypeProps) {
  const { transaction, scope, id } = props

  const [row] = await transaction
    .select()
    .from(schema.taskTypes)
    .where(
      and(
        eq(schema.taskTypes.id, id),
        inScope({ table: schema.taskTypes, scope }),
      ),
    )

  return row
}

interface ActiveCustomTypesProps {
  transaction: Tx
  scope: Scope
}

async function activeCustomTypes(props: ActiveCustomTypesProps) {
  const { transaction, scope } = props

  const [row] = await transaction
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.taskTypes)
    .where(
      and(
        inScope({ table: schema.taskTypes, scope }),
        eq(schema.taskTypes.isSystem, false),
        isNull(schema.taskTypes.archivedAt),
      ),
    )

  return row?.n ?? 0
}

export interface AssertTypeSlotProps {
  transaction: Tx
  scope: Scope
}

export async function assertTypeSlot(props: AssertTypeSlotProps) {
  const { transaction, scope } = props

  const user = await currentUser({ userId: scope.userId })
  const isOverFreeLimit =
    !hasProAccess({ user }) &&
    (await activeCustomTypes({ transaction, scope })) >=
      FREE_LIMITS.customWorkTypes
  if (isOverFreeLimit) {
    throw new ApiError(ErrorReason.PlanLimitCustomTypes, ErrorCode.Forbidden)
  }
}

export interface CleanTypeProps {
  input: TaskTypeInput
}

/** Typ bez SP nie ma wartości domyślnej, a typ z wymaganymi SP musi ją mieć. */
export function cleanType(props: CleanTypeProps): TaskTypeInput {
  const { input } = props

  const hidesStoryPoints =
    input.storyPointsRequirement === FieldRequirement.Hidden
  if (hidesStoryPoints) {
    return { ...input, defaultStoryPoints: null }
  }

  const lacksRequiredDefault =
    input.storyPointsRequirement === FieldRequirement.Required &&
    input.defaultStoryPoints === null
  if (lacksRequiredDefault) {
    throw invalid({ field: 'defaultStoryPoints' })
  }

  const linkLabel = input.linkLabel || 'Link'

  return { ...input, linkLabel }
}

export interface AssertUniqueTypeNameProps {
  transaction: Tx
  scope: Scope
  name: string
  exceptId?: string
}

export async function assertUniqueTypeName(props: AssertUniqueTypeNameProps) {
  const { transaction, scope, name, exceptId } = props

  const exceptIdFilter = exceptId
    ? ne(schema.taskTypes.id, exceptId)
    : undefined

  const [dupe] = await transaction
    .select({ id: schema.taskTypes.id })
    .from(schema.taskTypes)
    .where(
      and(
        inScope({ table: schema.taskTypes, scope }),
        eq(
          nameKey({ column: schema.taskTypes.name }),
          lowerName({ value: name }),
        ),
        exceptIdFilter,
      ),
    )
  if (dupe) {
    throw conflict({ reason: ErrorReason.NameTaken, field: 'name' })
  }
}

export interface ListTaskTypesProps {
  scope: Scope
}

/** Rodzaje pracy konta w ustalonej kolejności. */
export async function listTaskTypes(props: ListTaskTypesProps) {
  const { scope } = props

  const rows = await database
    .select()
    .from(schema.taskTypes)
    .where(inScope({ table: schema.taskTypes, scope }))
    .orderBy(asc(schema.taskTypes.sortOrder))

  return rows.map(toTaskType)
}

export interface CreateTaskTypeProps {
  scope: Scope
  input: TaskTypeInput
}

/** Nowy własny rodzaj pracy na końcu listy (unikalna nazwa, limit planu Free). */
export async function createTaskType(props: CreateTaskTypeProps) {
  const { scope, input } = props

  const row = await database.transaction(async (transaction) => {
    await assertUniqueTypeName({ transaction, scope, name: input.name })
    await assertTypeSlot({ transaction, scope })
    const [{ n: count } = { n: 0 }] = await transaction
      .select({ n: sql<number>`count(*)::int` })
      .from(schema.taskTypes)
      .where(inScope({ table: schema.taskTypes, scope }))
    const [created] = await transaction
      .insert(schema.taskTypes)
      .values({
        ...input,
        ...owner({ scope }),
        kind: WorkKind.Custom,
        isSystem: false,
        sortOrder: count,
      })
      .returning()

    return created!
  })

  return toTaskType(row)
}

export interface UpdateTaskTypeProps {
  scope: Scope
  id: string
  input: TaskTypeInput
}

export async function updateTaskType(props: UpdateTaskTypeProps) {
  const { scope, id, input } = props

  const row = await database.transaction(async (transaction) => {
    const isForeignType = !(await ownTaskType({ transaction, scope, id }))
    if (isForeignType) {
      throw notFound()
    }

    await assertUniqueTypeName({
      transaction,
      scope,
      name: input.name,
      exceptId: id,
    })
    const [updated] = await transaction
      .update(schema.taskTypes)
      .set(input)
      .where(eq(schema.taskTypes.id, id))
      .returning()

    return updated!
  })

  return toTaskType(row)
}

export interface SetTaskTypeArchivedProps {
  scope: Scope
  id: string
  archived: boolean
}

/** Archiwizacja albo przywrócenie; wbudowanych nie archiwizujemy, przywrócenie liczy się do limitu. */
export async function setTaskTypeArchived(props: SetTaskTypeArchivedProps) {
  const { scope, id, archived } = props

  const row = await database.transaction(async (transaction) => {
    const type = await ownTaskType({ transaction, scope, id })
    if (!type) {
      throw notFound()
    }

    const archivesSystemType = type.isSystem && archived
    if (archivesSystemType) {
      throw conflict({ reason: ErrorReason.TypeSystemArchive })
    }

    const restoresCustomType = !archived && !type.isSystem && type.archivedAt
    if (restoresCustomType) {
      await assertTypeSlot({ transaction, scope })
    }

    const archivedAt = archived ? new Date() : null

    const [updated] = await transaction
      .update(schema.taskTypes)
      .set({ archivedAt })
      .where(eq(schema.taskTypes.id, id))
      .returning()

    return updated!
  })

  return toTaskType(row)
}
