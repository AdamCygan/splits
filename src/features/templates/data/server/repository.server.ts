import { inScope, owner } from '#/server/db/scope'
import type { Scope } from '#/server/db/scope'
import { ownProject } from '#/features/projects/data/server/repository.server'
import { ownTaskType } from '#/features/task-types/data/server/repository.server'
import { assertFreeSlot } from '#/features/billing/data/server/limits.server'
import { FREE_LIMITS } from '#/features/billing/domain/plans'
import { database } from '#/server/db/client'
import type { Tx } from '#/server/db/client'
import { countRows, reorder } from '#/server/db/helpers'
import * as schema from '#/server/db/schema'
import { ApiError, conflict, invalid, notFound } from '#/server/http/errors'
import { and, asc, eq, sql } from 'drizzle-orm'
import type { z } from 'zod'
import type { templateInput } from './inputs.server'
import { toTemplate } from './mappers.server'
import { ErrorCode } from '#/shared/domain/error-code'
import { ErrorReason } from '#/shared/domain/error-reason'

export interface TemplateCountProps {
  transaction: Tx
  scope: Scope
}

export const templateCount = (props: TemplateCountProps) => {
  const { transaction, scope } = props

  return countRows({
    rows: transaction
      .select({ n: sql<number>`count(*)::int` })
      .from(schema.quickTemplates)
      .where(inScope({ table: schema.quickTemplates, scope })),
  })
}

export interface ListTemplatesProps {
  transaction: Tx
  scope: Scope
}

export const listTemplates = (props: ListTemplatesProps) => {
  const { transaction, scope } = props

  return transaction
    .select()
    .from(schema.quickTemplates)
    .where(inScope({ table: schema.quickTemplates, scope }))
    .orderBy(asc(schema.quickTemplates.sortOrder))
}

interface TemplateRefs {
  taskTypeId: string
  projectId: string | null
  hotkey: number | null
}

export interface CheckTemplateProps {
  transaction: Tx
  scope: Scope
  input: TemplateRefs
  exceptId?: string
}

export async function checkTemplate(props: CheckTemplateProps) {
  const { transaction, scope, input, exceptId } = props

  const isForeignType = !(await ownTaskType({
    transaction,
    scope,
    id: input.taskTypeId,
  }))
  if (isForeignType) {
    throw new ApiError(
      ErrorReason.TypeUnknown,
      ErrorCode.Validation,
      'taskTypeId',
    )
  }

  const isForeignProject =
    input.projectId &&
    !(await ownProject({ transaction, scope, id: input.projectId }))
  if (isForeignProject) {
    throw invalid({ field: 'projectId' })
  }

  const hasHotkey = input.hotkey !== null
  if (hasHotkey) {
    const all = await listTemplates({ transaction, scope })
    const isHotkeyTaken = all.some((otherTemplate) => {
      const takesHotkey =
        otherTemplate.id !== exceptId && otherTemplate.hotkey === input.hotkey

      return takesHotkey
    })
    if (isHotkeyTaken) {
      throw conflict({ reason: ErrorReason.HotkeyTaken, field: 'hotkey' })
    }
  }
}

export type TemplateInput = z.infer<typeof templateInput>

interface OwnTemplateProps {
  scope: Scope
  id: string
}

const ownTemplate = (props: OwnTemplateProps) => {
  const { scope, id } = props

  return and(
    eq(schema.quickTemplates.id, id),
    inScope({ table: schema.quickTemplates, scope }),
  )
}

export interface GetTemplatesProps {
  scope: Scope
}

/** Szybkie szablony konta w ustalonej kolejności. */
export async function getTemplates(props: GetTemplatesProps) {
  const { scope } = props

  return (await listTemplates({ transaction: database, scope })).map(toTemplate)
}

export interface CreateTemplateProps {
  scope: Scope
  input: TemplateInput
}

/** Nowy szablon na końcu listy (własny rodzaj pracy i projekt, wolny skrót, limit Free). */
export async function createTemplate(props: CreateTemplateProps) {
  const { scope, input } = props

  const row = await database.transaction(async (transaction) => {
    await assertFreeSlot({
      userId: scope.userId,
      count: () => templateCount({ transaction, scope }),
      limit: FREE_LIMITS.quickTemplates,
      code: ErrorReason.PlanLimitTemplates,
    })
    await checkTemplate({ transaction, scope, input })
    const all = await listTemplates({ transaction, scope })
    const [created] = await transaction
      .insert(schema.quickTemplates)
      .values({ ...input, ...owner({ scope }), sortOrder: all.length })
      .returning()

    return created!
  })

  return toTemplate(row)
}

export interface ReorderTemplatesProps {
  scope: Scope
  ids: Array<string>
}

/** Nowa kolejność szablonów (wszystkie id konta). */
export async function reorderTemplates(props: ReorderTemplatesProps) {
  const { scope, ids } = props

  const rows = await database.transaction(async (transaction) => {
    await reorder({ transaction, table: schema.quickTemplates, scope, ids })

    return listTemplates({ transaction, scope })
  })

  return rows.map(toTemplate)
}

export interface UpdateTemplateProps {
  scope: Scope
  id: string
  input: TemplateInput
}

export async function updateTemplate(props: UpdateTemplateProps) {
  const { scope, id, input } = props

  const row = await database.transaction(async (transaction) => {
    await checkTemplate({ transaction, scope, input, exceptId: id })
    const [updated] = await transaction
      .update(schema.quickTemplates)
      .set(input)
      .where(ownTemplate({ scope, id }))
      .returning()
    if (!updated) {
      throw notFound()
    }

    return updated
  })

  return toTemplate(row)
}

export interface RemoveTemplateProps {
  scope: Scope
  id: string
}

export async function removeTemplate(props: RemoveTemplateProps) {
  const { scope, id } = props

  await database.delete(schema.quickTemplates).where(ownTemplate({ scope, id }))
}
