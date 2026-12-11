import type { MiddlewareHandler } from 'hono'
import { serverEnv } from '#/server/env'
import type { AppEnv } from '#/server/http/context'
import { ApiError, notFound } from '#/server/http/errors'
import { findUser } from '../data/server/accounts.server'
import { ErrorCode } from '#/shared/domain/error-code'
import { isAdmin } from '#/shared/domain/roles'
import { ErrorReason } from '#/shared/domain/error-reason'

/**
 * Dostęp tylko dla roli „admin”, sprawdzanej w bazie przy każdym żądaniu (odebranie roli
 * działa od razu). Przy ADMIN_REQUIRE_2FA=true admin musi mieć logowanie dwuetapowe.
 * Dla wszystkich innych API admina nie istnieje: dostają to samo 404 co pod zmyślonym adresem.
 */
export const requireAdmin: MiddlewareHandler<AppEnv> = async (
  context,
  next,
) => {
  const user = await findUser({ id: context.get('userId') }).catch(
    (error: unknown) => {
      const isApiError = error instanceof ApiError
      if (isApiError) {
        return null
      }

      throw error
    },
  )
  const isNotActiveAdmin =
    !user || !isAdmin({ roles: user.roles }) || user.disabledAt
  if (isNotActiveAdmin) {
    throw notFound()
  }

  const isMissingRequiredTwoFactor =
    serverEnv.adminRequire2fa && !user.totpEnabledAt
  if (isMissingRequiredTwoFactor) {
    throw new ApiError(ErrorReason.AdminTwoFactorRequired, ErrorCode.Forbidden)
  }

  context.set('admin', user)
  await next()
}
