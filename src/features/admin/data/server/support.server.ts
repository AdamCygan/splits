import type { UserRow, findUser } from './accounts.server'

import { z } from 'zod'

import { describeDevice } from '#/lib/user-agent'

import { database } from '#/server/db/client'

import { notFound } from '#/server/http/errors'

import { listInvoices } from '#/features/billing/data/server/repository.server'

import {
  cancelPendingEmail,
  disableTwoFactor,
  notify,
  revokeSession,
  sendEmailConfirmation,
  sessionsOf,
} from '#/features/account/data/server/notifications.server'

import { revokeAllSessions } from './accounts.server'
import { log } from './audit-log.server'
import { AdminActionKind } from '#/features/admin/domain/admin'
import { EmailKind } from '#/server/email'

/** Powód wyłączenia 2FA trafia do dziennika: jak potwierdzono, że prosi właściciel konta. */
export const twoFactorInput = z.object({
  reason: z.string().trim().min(10).max(300),
})

export interface ResendUserVerificationProps {
  admin: UserRow
  user: Awaited<ReturnType<typeof findUser>>
}

export async function resendUserVerification(
  props: ResendUserVerificationProps,
) {
  const { admin, user } = props

  await database.transaction(async (transaction) => {
    await sendEmailConfirmation({ transaction, user, newEmail: null })
    await log({
      transaction,
      admin,
      target: user,
      action: AdminActionKind.EmailVerificationSent,
    })
  })

  return
}

export interface CancelUserEmailChangeProps {
  admin: UserRow
  user: Awaited<ReturnType<typeof findUser>>
}

export async function cancelUserEmailChange(props: CancelUserEmailChangeProps) {
  const { admin, user } = props

  await database.transaction(async (transaction) => {
    const pending = await cancelPendingEmail({ transaction, userId: user.id })
    if (!pending) {
      throw notFound()
    }

    await log({
      transaction,
      admin,
      target: user,
      action: AdminActionKind.EmailChangeCanceled,
      detail: pending,
    })
  })

  return
}

export interface RevokeUserSessionProps {
  admin: UserRow
  user: Awaited<ReturnType<typeof findUser>>
  sessionId: string
}

/** Wylogowanie jednego urządzenia (rodziny refresh tokenów). */
export async function revokeUserSession(props: RevokeUserSessionProps) {
  const { admin, user, sessionId } = props

  const session = (
    await sessionsOf({ userId: user.id, currentFamily: null })
  ).find((activeSession) => activeSession.id === sessionId)
  if (!session) {
    throw notFound()
  }

  const device = describeDevice({ userAgent: session.userAgent })

  await database.transaction(async (transaction) => {
    await revokeSession({ transaction, userId: user.id, familyId: sessionId })
    const deviceItem = device
      ? `${device.browser}, ${device.operatingSystem}`
      : null

    await log({
      transaction,
      admin,
      target: user,
      action: AdminActionKind.SessionRevoked,
      detail: [deviceItem, session.ip].filter(Boolean).join(' · ') || null,
    })
  })

  return
}

export interface DisableUserTwoFactorProps {
  admin: UserRow
  user: Awaited<ReturnType<typeof findUser>>
  input: z.infer<typeof twoFactorInput>
}

/**
 * Wyłączenie 2FA po utracie telefonu: tylko po sprawdzeniu tożsamości (powód w dzienniku).
 * Konto jest wylogowane wszędzie, a właściciel dostaje e-mail. Nie na własnym koncie.
 */
export async function disableUserTwoFactor(props: DisableUserTwoFactorProps) {
  const { admin, user, input } = props

  await database.transaction(async (transaction) => {
    await disableTwoFactor({ transaction, userId: user.id })
    await revokeAllSessions({ transaction, userId: user.id })
    await log({
      transaction,
      admin,
      target: user,
      action: AdminActionKind.TwoFactorDisabled,
      detail: input.reason,
    })
  })
  await notify({ user, kind: EmailKind.TwoFactorOff })

  return
}

export interface ListUserInvoicesProps {
  admin: UserRow
  user: Awaited<ReturnType<typeof findUser>>
}

/** Faktury klienta ze Stripe; samo obejrzenie też trafia do dziennika (dane rozliczeniowe). */
export async function listUserInvoices(props: ListUserInvoicesProps) {
  const { admin, user } = props

  const invoices = await listInvoices({ customerId: user.stripeCustomerId })
  if (user.stripeCustomerId) {
    await database.transaction((transaction) =>
      log({
        transaction,
        admin,
        target: user,
        action: AdminActionKind.InvoicesViewed,
      }),
    )
  }

  return invoices
}
