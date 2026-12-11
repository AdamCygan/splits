import { and, count, desc, eq, ilike, or } from 'drizzle-orm'

import { z } from 'zod'

import { database } from '#/server/db/client'

import { adminActions } from '#/server/db/schema'

import { PAGE_SIZE } from './accounts.server'
import { AdminActionKind } from '#/features/admin/domain/admin'

export const actionsInput = z.object({
  /** Fragment adresu admina. */
  admin: z.string().trim().max(320).optional(),
  /** Fragment adresu konta, którego dotyczy akcja. */
  target: z.string().trim().max(320).optional(),
  /** Dokładnie to konto (historia na stronie użytkownika). */
  targetId: z.uuid().optional(),
  action: z.enum(AdminActionKind).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
})

export interface LikeProps {
  value: string
}

export const like = (props: LikeProps) => {
  const { value } = props

  return `%${value.replace(/[\\%_]/g, '\\$&')}%`
}

export interface ListActionsProps {
  input: z.infer<typeof actionsInput>
}

export async function listActions(props: ListActionsProps) {
  const { input } = props

  const adminFilter = input.admin
    ? ilike(adminActions.adminEmail, like({ value: input.admin }))
    : undefined
  const targetFilter = input.target
    ? or(ilike(adminActions.targetEmail, like({ value: input.target })))
    : undefined
  const targetIdFilter = input.targetId
    ? eq(adminActions.targetUserId, input.targetId)
    : undefined
  const actionFilter = input.action
    ? eq(adminActions.action, input.action)
    : undefined

  const where = and(adminFilter, targetFilter, targetIdFilter, actionFilter)
  const [[total], rows] = await Promise.all([
    database.select({ count: count() }).from(adminActions).where(where),
    database
      .select()
      .from(adminActions)
      .where(where)
      .orderBy(desc(adminActions.createdAt))
      .limit(PAGE_SIZE)
      .offset((input.page - 1) * PAGE_SIZE),
  ])

  const items = rows.map((row) => ({
    id: row.id,
    adminEmail: row.adminEmail,
    targetUserId: row.targetUserId,
    targetEmail: row.targetEmail,
    action: row.action,
    detail: row.detail,
    createdAt: row.createdAt.toISOString(),
  }))
  const totalValue = total?.count ?? 0

  return {
    items,
    total: totalValue,
    page: input.page,
    pageSize: PAGE_SIZE,
  }
}
