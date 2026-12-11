import type { Context } from 'hono'
import type { Scope } from '#/server/db/scope'
import type { AppEnv } from './context'

export interface ScopeOfProps {
  context: Context<AppEnv>
}

/** Konto i bieżąca przestrzeń żądania (ustawia middleware przestrzeni). */
export const scopeOf = (props: ScopeOfProps): Scope => {
  const { context } = props

  const userId = context.get('userId')
  const workspaceId = context.get('workspaceId')

  return {
    userId,
    workspaceId,
  }
}
