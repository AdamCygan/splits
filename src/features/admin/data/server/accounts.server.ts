import { database } from '#/server/db/client'
import type { Tx } from '#/server/db/client'
import { refreshTokens, users } from '#/server/db/schema'
import { notFound } from '#/server/http/errors'
import { and, eq, isNull } from 'drizzle-orm'
import { z } from 'zod'

export type UserRow = typeof users.$inferSelect

/** Wierszy na stronę listy kont i dziennika zmian. */
export const PAGE_SIZE = 25

/** Doba w milisekundach (okna aktywności w statystykach). */
export const DAY = 86_400_000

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
