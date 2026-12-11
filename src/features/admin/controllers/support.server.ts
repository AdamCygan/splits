import {
  resendUserVerification,
  cancelUserEmailChange,
  revokeUserSession,
  disableUserTwoFactor,
  listUserInvoices,
  twoFactorInput,
} from '../data/server/support.server'
import { Hono } from 'hono'
import type { AppEnv } from '#/server/http/context'
import { ApiError, invalid, notFound } from '#/server/http/errors'
import { body } from '#/server/http/inputs'
import { findUser } from '../data/server/accounts.server'
import { ErrorCode } from '#/shared/domain/error-code'
import { ErrorReason } from '#/shared/domain/error-reason'

/**
 * Obsługa klienta: link potwierdzający, oczekująca zmiana e-maila, pojedyncze urządzenia,
 * 2FA po utracie telefonu i faktury. Każda akcja trafia do dziennika zmian.
 */
export const supportRoutes = new Hono<AppEnv>()
  .post('/users/:id/email/verify', async (context) => {
    const admin = context.get('admin')!
    const user = await findUser({ id: context.req.param('id') })
    if (user.isDemo) {
      throw invalid()
    }

    if (user.emailVerifiedAt) {
      throw new ApiError(ErrorReason.AuthAlreadyVerified, ErrorCode.Conflict)
    }

    await resendUserVerification({ admin, user })

    return context.body(null, 204)
  })

  .delete('/users/:id/email/pending', async (context) => {
    const admin = context.get('admin')!
    const user = await findUser({ id: context.req.param('id') })

    await cancelUserEmailChange({ admin, user })

    return context.body(null, 204)
  })

  /** Wylogowanie jednego urządzenia (rodziny refresh tokenów). */
  .delete('/users/:id/sessions/:sessionId', async (context) => {
    const admin = context.get('admin')!
    const user = await findUser({ id: context.req.param('id') })
    const sessionId = context.req.param('sessionId')

    await revokeUserSession({ admin, user, sessionId })

    return context.body(null, 204)
  })

  /**
   * Wyłączenie 2FA po utracie telefonu: tylko po sprawdzeniu tożsamości (powód w dzienniku).
   * Konto jest wylogowane wszędzie, a właściciel dostaje e-mail. Nie na własnym koncie.
   */
  .post('/users/:id/2fa/disable', async (context) => {
    const admin = context.get('admin')!
    const user = await findUser({ id: context.req.param('id') })
    const input = await body({ context, schema: twoFactorInput })
    const isSelf = user.id === admin.id
    if (isSelf) {
      throw new ApiError(ErrorReason.AdminSelf, ErrorCode.Validation)
    }

    if (!user.totpEnabledAt) {
      throw notFound()
    }

    await disableUserTwoFactor({ admin, user, input })

    return context.body(null, 204)
  })

  /** Faktury klienta ze Stripe; samo obejrzenie też trafia do dziennika (dane rozliczeniowe). */
  .get('/users/:id/invoices', async (context) => {
    const admin = context.get('admin')!
    const user = await findUser({ id: context.req.param('id') })

    return context.json(await listUserInvoices({ admin, user }))
  })
