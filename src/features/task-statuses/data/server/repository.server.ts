import { inScope, owner } from '#/server/db/scope'
import type { Scope } from '#/server/db/scope'
import type { TaskStatusInput } from '../dto'
import { toStatus } from './mappers.server'
import { FREE_LIMITS } from '#/features/billing/domain/plans'
import { assertFreeSlot } from '#/features/billing/data/server/limits.server'
import { database } from '#/server/db/client'
import type { Tx } from '#/server/db/client'
import { countRows, lowerName, reorder } from '#/server/db/helpers'
import * as schema from '#/server/db/schema'
import { conflict, notFound } from '#/server/http/errors'
import { and, asc, eq, isNull, ne, sql } from 'drizzle-orm'
import { ErrorReason } from '#/shared/domain/error-reason'

export interface ActiveStatusesProps {
  transaction: Tx
  scope: Scope
}

export const activeStatuses = (props: ActiveStatusesProps) => {
  const { transaction, scope } = props

  return countRows({
    rows: transaction
      .select({ n: sql<number>`count(*)::int` })
      .from(schema.taskStatuses)
      .where(
        and(
          inScope({ table: schema.taskStatuses, scope }),
          isNull(schema.taskStatuses.archivedAt),
        ),
      ),
  })
}

export interface ListStatusesProps {
  transaction: Tx
  scope: Scope
}

export const listStatuses = (props: ListStatusesProps) => {
  const { transaction, scope } = props

  return transaction
    .select()
    .from(schema.taskStatuses)
    .where(inScope({ table: schema.taskStatuses, scope }))
    .orderBy(asc(schema.taskStatuses.sortOrder))
}

export interface OwnStatusProps {
  transaction: Tx
  scope: Scope
  id: string
}

export async function ownStatus(props: OwnStatusProps) {
  const { transaction, scope, id } = props

  const [row] = await transaction
    .select()
    .from(schema.taskStatuses)
    .where(
      and(
        eq(schema.taskStatuses.id, id),
        inScope({ table: schema.taskStatuses, scope }),
      ),
    )
  if (!row) {
    throw notFound()
  }

  return row
}

export interface AssertNotLastInCategoryProps {
  transaction: Tx
  status: typeof schema.taskStatuses.$inferSelect
}

/** Każda grupa (do zrobienia / w trakcie / gotowe) musi mieć choć jeden aktywny status. */
export async function assertNotLastInCategory(
  props: AssertNotLastInCategoryProps,
) {
  const { transaction, status } = props

  const [row] = await transaction
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.taskStatuses)
    .where(
      and(
        eq(schema.taskStatuses.workspaceId, status.workspaceId),
        eq(schema.taskStatuses.category, status.category),
        isNull(schema.taskStatuses.archivedAt),
        ne(schema.taskStatuses.id, status.id),
      ),
    )
  const isUnused = (row?.n ?? 0) === 0
  if (isUnused) {
    throw conflict({ reason: ErrorReason.StatusLastInCategory })
  }
}

interface FreeStatusSlotProps {
  transaction: Tx
  scope: Scope
}

const freeStatusSlot = (props: FreeStatusSlotProps) => {
  const { transaction, scope } = props

  return assertFreeSlot({
    userId: scope.userId,
    count: () => activeStatuses({ transaction, scope }),
    limit: FREE_LIMITS.statuses,
    code: ErrorReason.PlanLimitStatuses,
  })
}

export interface GetStatusesProps {
  scope: Scope
}

/** Statusy konta w ustalonej kolejności. */
export async function getStatuses(props: GetStatusesProps) {
  const { scope } = props

  return (await listStatuses({ transaction: database, scope })).map(toStatus)
}

export interface CreateStatusProps {
  scope: Scope
  input: TaskStatusInput
}

/** Nowy status na końcu listy (unikalna nazwa, limit planu Free). */
export async function createStatus(props: CreateStatusProps) {
  const { scope, input } = props

  const row = await database.transaction(async (transaction) => {
    await freeStatusSlot({ transaction, scope })
    const all = await listStatuses({ transaction, scope })
    const isNameTaken = all.some(
      (existingStatus) =>
        lowerName({ value: existingStatus.name }) ===
        lowerName({ value: input.name }),
    )
    if (isNameTaken) {
      throw conflict({ reason: ErrorReason.NameTaken, field: 'name' })
    }

    const [created] = await transaction
      .insert(schema.taskStatuses)
      .values({ ...input, ...owner({ scope }), sortOrder: all.length })
      .returning()

    return created!
  })

  return toStatus(row)
}

export interface ReorderStatusesProps {
  scope: Scope
  ids: Array<string>
}

/** Nowa kolejność statusów (wszystkie id konta). */
export async function reorderStatuses(props: ReorderStatusesProps) {
  const { scope, ids } = props

  const rows = await database.transaction(async (transaction) => {
    await reorder({ transaction, table: schema.taskStatuses, scope, ids })

    return listStatuses({ transaction, scope })
  })

  return rows.map(toStatus)
}

export interface UpdateStatusProps {
  scope: Scope
  id: string
  input: TaskStatusInput
}

/** Zmiana statusu; w każdej kategorii musi zostać co najmniej jeden aktywny. */
export async function updateStatus(props: UpdateStatusProps) {
  const { scope, id, input } = props

  const row = await database.transaction(async (transaction) => {
    const status = await ownStatus({ transaction, scope, id })
    const all = await listStatuses({ transaction, scope })
    const isNameTaken = all.some((existingStatus) => {
      const isDuplicateName =
        existingStatus.id !== id &&
        lowerName({ value: existingStatus.name }) ===
          lowerName({ value: input.name })

      return isDuplicateName
    })
    if (isNameTaken) {
      throw conflict({ reason: ErrorReason.NameTaken, field: 'name' })
    }

    const changesActiveCategory =
      status.category !== input.category && !status.archivedAt
    if (changesActiveCategory) {
      await assertNotLastInCategory({ transaction, status })
    }

    const [updated] = await transaction
      .update(schema.taskStatuses)
      .set(input)
      .where(eq(schema.taskStatuses.id, id))
      .returning()

    return updated!
  })

  return toStatus(row)
}

export interface SetDefaultStatusProps {
  scope: Scope
  id: string
}

/** Status domyślny dla nowych zadań (dokładnie jeden). */
export async function setDefaultStatus(props: SetDefaultStatusProps) {
  const { scope, id } = props

  const rows = await database.transaction(async (transaction) => {
    const status = await ownStatus({ transaction, scope, id })
    if (status.archivedAt) {
      throw notFound()
    }

    await transaction
      .update(schema.taskStatuses)
      .set({ isDefault: false })
      .where(inScope({ table: schema.taskStatuses, scope }))
    await transaction
      .update(schema.taskStatuses)
      .set({ isDefault: true })
      .where(eq(schema.taskStatuses.id, id))

    return listStatuses({ transaction, scope })
  })

  return rows.map(toStatus)
}

export interface SetStatusArchivedProps {
  scope: Scope
  id: string
  archived: boolean
}

/**
 * Archiwizacja albo przywrócenie. Systemowego ani domyślnego nie archiwizujemy;
 * przywrócenie liczy się do limitu planu Free.
 */
export async function setStatusArchived(props: SetStatusArchivedProps) {
  const { scope, id, archived } = props

  const row = await database.transaction(async (transaction) => {
    const status = await ownStatus({ transaction, scope, id })
    if (archived) {
      if (status.isSystem) {
        throw conflict({ reason: ErrorReason.StatusSystemArchive })
      }

      if (status.isDefault) {
        throw conflict({ reason: ErrorReason.StatusDefaultArchive })
      }

      await assertNotLastInCategory({ transaction, status })
    } else if (status.archivedAt) {
      await freeStatusSlot({ transaction, scope })
    }

    const archivedAt = archived ? new Date() : null

    const [updated] = await transaction
      .update(schema.taskStatuses)
      .set({ archivedAt })
      .where(eq(schema.taskStatuses.id, id))
      .returning()

    return updated!
  })

  return toStatus(row)
}
