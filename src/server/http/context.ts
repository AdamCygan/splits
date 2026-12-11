import type { Locale } from '#/i18n/config'
import type { users } from '../db/schema'

export interface AppVariables {
  locale: Locale
  userId: string
  /** Bieżąca sesja (rodzina refresh tokenów) z access tokenu; null dla starszych tokenów. */
  sessionId: string | null
  /** Bieżąca przestrzeń konta (ciasteczko app_ws, sprawdzone w middleware). */
  workspaceId: string
  traceId: string
  /** Tylko w /admin: zalogowany administrator (ustawia requireAdmin). */
  admin?: typeof users.$inferSelect
}

/** Zmienne dostępne w handlerach Hono (`c.get('userId')`). */
export interface AppEnv {
  Variables: AppVariables
}
