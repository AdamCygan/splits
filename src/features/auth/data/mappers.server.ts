import type { User } from '#/features/auth/data/dto'
import type * as schema from '#/server/db/schema'

export interface ToUserProps {
  userRow: typeof schema.users.$inferSelect
}

export const toUser = ({ userRow }: ToUserProps): User => {
  const hasEmailVerifiedAtOrIsDemo =
    userRow.emailVerifiedAt !== null || userRow.isDemo

  const hasPassword = userRow.passwordHash !== null

  return {
    id: userRow.id,
    username: userRow.username,
    email: userRow.email,
    displayName: userRow.displayName,
    roles: userRow.roles,
    plan: userRow.plan,
    hasPassword,
    isDemo: userRow.isDemo,
    emailVerified: hasEmailVerifiedAtOrIsDemo,
  }
}
