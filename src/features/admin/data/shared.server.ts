import type { AdminActionKind } from '#/features/admin/domain/admin'
import { database } from '#/server/db/client'
import type { Tx } from '#/server/db/client'
import { adminActions, refreshTokens, users } from '#/server/db/schema'
import { notFound } from '#/server/http/errors'
import { and, eq, isNull } from 'drizzle-orm'
import { z } from 'zod'

export type UserRow = typeof users.$inferSelect

export const PAGE_SIZE = 25

export const ACTIVE_SUBSCRIPTION = ['active', 'trialing', 'past_due']

export const DAY = 86_400_000

export interface LogProps {
  transaction: Tx
  admin: UserRow
  target: Pick<UserRow, 'id' | 'email'> | null
  action: AdminActionKind
  detail?: string | null
}

/** Wpis w dzienniku zmian; `target` = null przy akcjach na wielu kontach. */
export function log(props: LogProps) {
  const { transaction, admin, target, action, detail = null } = props

  return transaction.insert(adminActions).values({
    adminId: admin.id,
    adminEmail: admin.email,
    targetUserId: target?.id ?? null,
    targetEmail: target?.email ?? null,
    action,
    detail,
  })
}

export interface FindUserProps {
  id: string
}

export async function findUser(props: FindUserProps) {
  const { id } = props

  const isInvalidId = !z.uuid().safeParse(id).success
  if (isInvalidId) {
    throw notFound()
  }

  const [user] = await database.select().from(users).where(eq(users.id, id))
  if (!user) {
    throw notFound()
  }

  return user
}

export interface RevokeAllSessionsProps {
  transaction: Tx
  userId: string
}

export const revokeAllSessions = (props: RevokeAllSessionsProps) => {
  const { transaction, userId } = props

  return transaction
    .update(refreshTokens)
    .set({ revokedAt: new Date() })
    .where(
      and(eq(refreshTokens.userId, userId), isNull(refreshTokens.revokedAt)),
    )
}
