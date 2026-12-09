import type { User } from '#/features/auth/data/dto'
import type * as schema from '#/server/db/schema'

export interface ToUserProps {
  userRow: typeof schema.users.$inferSelect
}

export const toUser = ({ userRow }: ToUserProps): User => ({
  id: userRow.id,
  username: userRow.username,
  email: userRow.email,
  displayName: userRow.displayName,
  roles: userRow.roles,
  plan: userRow.plan,
  hasPassword: userRow.passwordHash !== null,
  isDemo: userRow.isDemo,
  emailVerified: userRow.emailVerifiedAt !== null || userRow.isDemo,
})
