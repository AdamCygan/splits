import { randomInt } from 'node:crypto'
import { and, asc, desc, eq, gt, isNull } from 'drizzle-orm'
import { Locale } from '#/i18n/config'
import { site } from '#/config/site'
import { verifyPassword } from '#/features/auth/data/server/passwords.server'
import { activeSessions } from '#/features/auth/data/server/sessions.server'
import { randomToken, sha } from '#/features/auth/data/server/tokens.server'
import {
  decryptSecret,
  hashRecoveryCode,
  verifyTotp,
} from '#/features/auth/data/server/totp.server'
import type { Tx } from '#/server/db/client'
import { database } from '#/server/db/client'
import {
  authTokens,
  externalLogins,
  refreshTokens,
  userSettings,
  users,
  AuthTokenPurpose,
} from '#/server/db/schema'
import { accountEmail, sendEmail, EmailKind } from '#/server/email'
import { serverEnv } from '#/server/env'
import { ApiError } from '#/server/http/errors'
import { ErrorCode } from '#/shared/domain/error-code'
import type { IdentityInput } from '#/features/account/data/dto'
import { ErrorReason } from '#/shared/domain/error-reason'
import { ExternalLoginProvider } from '#/features/auth/domain/external-login'

type UserRow = typeof users.$inferSelect

export const EMAIL_TOKEN_HOURS = 24

export interface LocaleOfProps {
  userId: string
}

/** Język e-maili: z ustawień konta (domyślnie angielski). */
export async function localeOf(props: LocaleOfProps): Promise<Locale> {
  const { userId } = props

  const [row] = await database
    .select({ locale: userSettings.locale })
    .from(userSettings)
    .where(eq(userSettings.userId, userId))

  const isPl = row?.locale === Locale.Pl

  const locale = isPl ? Locale.Pl : Locale.En

  return locale
}

interface LinkProps {
  path: string
}

const link = (props: LinkProps) => {
  const { path } = props

  return `${serverEnv.appUrl}${path}`
}

export interface NotifyProps {
  user: Pick<UserRow, 'id' | 'email' | 'displayName' | 'isDemo'>
  kind: Parameters<typeof accountEmail>[0]['kind']
  variables?: Record<string, string>
  to?: string
}

/** E-mail o koncie z imieniem, linkiem do ustawień bezpieczeństwa i adresem wsparcia. */
export async function notify(props: NotifyProps) {
  const { user, kind, variables = {}, to = user.email } = props

  if (user.isDemo) {
    return
  }

  await sendEmail({
    email: accountEmail({
      kind,
      locale: await localeOf({ userId: user.id }),
      to,
      variables: {
        name: user.displayName,
        link: link({ path: '/forgot-password' }),
        support: site.supportEmail,
        ...variables,
      },
    }),
  })
}

export interface SendEmailConfirmationProps {
  transaction: Tx
  user: Pick<UserRow, 'id' | 'email' | 'displayName' | 'isDemo'>
  newEmail: string | null
}

/** Link potwierdzający adres (rejestracja) albo nowy adres (zmiana e-maila), ważny 24 h. */
export async function sendEmailConfirmation(props: SendEmailConfirmationProps) {
  const { transaction, user, newEmail } = props

  // Poprzednie niewykorzystane linki tego rodzaju przestają działać.
  const purpose = newEmail
    ? AuthTokenPurpose.EmailChange
    : AuthTokenPurpose.EmailVerification

  await transaction
    .update(authTokens)
    .set({ usedAt: new Date() })
    .where(
      and(
        eq(authTokens.userId, user.id),
        eq(authTokens.purpose, purpose),
        isNull(authTokens.usedAt),
      ),
    )
  const token = randomToken()

  await transaction.insert(authTokens).values({
    userId: user.id,
    purpose,
    tokenHash: sha({ value: token }),
    newEmail,
    expiresAt: new Date(Date.now() + EMAIL_TOKEN_HOURS * 3_600_000),
  })
  const url = link({ path: `/confirm-email?token=${token}` })
  if (newEmail) {
    await notify({
      user,
      kind: EmailKind.EmailChange,
      variables: { link: url },
      to: newEmail,
    })
    await notify({
      user,
      kind: EmailKind.EmailChangeNotice,
      variables: {
        email: newEmail,
        link: link({ path: '/app/settings/account' }),
      },
    })
  } else {
    await notify({ user, kind: EmailKind.Verify, variables: { link: url } })
  }
}

export interface SecondFactorProps {
  transaction: Tx
  user: UserRow
  code: string
}

/**
 * Kod drugiego kroku: 6 cyfr z aplikacji albo kod zapasowy (jednorazowy).
 * Zapisuje zużyty krok TOTP albo usuwa kod zapasowy; zwraca false przy złym kodzie.
 */
export async function useSecondFactor(
  props: SecondFactorProps,
): Promise<boolean> {
  const { transaction, user, code } = props

  if (!user.totpSecret) {
    return false
  }

  const step = verifyTotp({
    secret: decryptSecret({ stored: user.totpSecret }),
    code,
    lastStep: user.totpLastStep,
  })
  const isValidCode = step !== null
  if (isValidCode) {
    await transaction
      .update(users)
      .set({ totpLastStep: step })
      .where(eq(users.id, user.id))

    return true
  }

  const hash = hashRecoveryCode(code)
  const isRecoveryCode =
    code.replace(/[^a-f0-9]/gi, '').length === 10 &&
    user.recoveryCodes.includes(hash)
  if (isRecoveryCode) {
    await transaction
      .update(users)
      .set({
        recoveryCodes: user.recoveryCodes.filter(
          (codeHash) => codeHash !== hash,
        ),
      })
      .where(eq(users.id, user.id))

    return true
  }

  return false
}

export interface ConfirmIdentityProps {
  transaction: Tx
  user: UserRow
  input: IdentityInput
}

/**
 * Potwierdzenie tożsamości przed zmianą wrażliwych ustawień: hasło (jeśli konto je ma)
 * i kod 2FA (jeśli włączone). Konto tylko z Google bez 2FA przechodzi samą sesją.
 */
export async function confirmIdentity(props: ConfirmIdentityProps) {
  const { transaction, user, input } = props

  const isWrongPassword =
    user.passwordHash &&
    !(await verifyPassword({
      password: input.password ?? '',
      stored: user.passwordHash,
    }))
  if (isWrongPassword) {
    throw new ApiError(
      ErrorReason.AuthWrongPassword,
      ErrorCode.Validation,
      'password',
    )
  }

  const isWrongSecondFactor =
    user.totpEnabledAt &&
    !(await useSecondFactor({ transaction, user, code: input.code ?? '' }))
  if (isWrongSecondFactor) {
    throw new ApiError(
      ErrorReason.AuthInvalidCode,
      ErrorCode.Validation,
      'code',
    )
  }
}

export const DELETE_CODE_MINUTES = 15

interface DeletionHashProps {
  userId: string
  code: string
}

/** Kod usunięcia konta nie musi być unikalny między kontami: haszujemy go z id konta. */
const deletionHash = (props: DeletionHashProps) => {
  const { userId, code } = props

  return sha({ value: `account_deletion:${userId}:${code}` })
}

export interface SendDeletionCodeProps {
  transaction: Tx
  user: Pick<UserRow, 'id' | 'email' | 'displayName' | 'isDemo'>
}

/**
 * Kod do usunięcia konta (6 cyfr, ważny 15 minut) na adres konta. Wcześniejsze kody
 * przestają działać. Potwierdza, że usuwa właściciel skrzynki, także konta bez hasła.
 */
export async function sendDeletionCode(props: SendDeletionCodeProps) {
  const { transaction, user } = props

  await transaction
    .update(authTokens)
    .set({ usedAt: new Date() })
    .where(
      and(
        eq(authTokens.userId, user.id),
        eq(authTokens.purpose, AuthTokenPurpose.AccountDeletion),
        isNull(authTokens.usedAt),
      ),
    )
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0')

  await transaction.insert(authTokens).values({
    userId: user.id,
    purpose: AuthTokenPurpose.AccountDeletion,
    tokenHash: deletionHash({ userId: user.id, code }),
    expiresAt: new Date(Date.now() + DELETE_CODE_MINUTES * 60_000),
  })
  await notify({
    user,
    kind: EmailKind.DeleteCode,
    variables: {
      code,
      minutes: String(DELETE_CODE_MINUTES),
    },
  })
}

export interface ConsumeDeletionCodeProps {
  transaction: Tx
  userId: string
  code: string
}

/** Zużywa kod usunięcia konta; zły, zużyty albo przeterminowany kod = błąd pola `code`. */
export async function consumeDeletionCode(props: ConsumeDeletionCodeProps) {
  const { transaction, userId, code } = props

  const [row] = await transaction
    .update(authTokens)
    .set({ usedAt: new Date() })
    .where(
      and(
        eq(authTokens.userId, userId),
        eq(authTokens.purpose, AuthTokenPurpose.AccountDeletion),
        eq(authTokens.tokenHash, deletionHash({ userId, code: code.trim() })),
        isNull(authTokens.usedAt),
        gt(authTokens.expiresAt, new Date()),
      ),
    )
    .returning({ id: authTokens.id })
  if (!row) {
    throw new ApiError(
      ErrorReason.AuthInvalidDeleteCode,
      ErrorCode.Validation,
      'code',
    )
  }
}

export interface PendingEmailOfProps {
  userId: string
}

/** Adres czekający na potwierdzenie (zmiana e-maila), jeśli link jeszcze działa. */
export async function pendingEmailOf(props: PendingEmailOfProps) {
  const { userId } = props

  const [pending] = await database
    .select({ email: authTokens.newEmail })
    .from(authTokens)
    .where(
      and(
        eq(authTokens.userId, userId),
        eq(authTokens.purpose, AuthTokenPurpose.EmailChange),
        isNull(authTokens.usedAt),
        gt(authTokens.expiresAt, new Date()),
      ),
    )
    .orderBy(desc(authTokens.createdAt))
    .limit(1)

  return pending?.email ?? null
}

export interface SecurityStatusProps {
  user: UserRow
}

/** Stan bezpieczeństwa konta (ustawienia klienta i panel admina). */
export async function securityStatus(props: SecurityStatusProps) {
  const { user } = props

  const [pendingEmail, [google]] = await Promise.all([
    pendingEmailOf({ userId: user.id }),
    database
      .select({ id: externalLogins.providerUserId })
      .from(externalLogins)
      .where(
        and(
          eq(externalLogins.userId, user.id),
          eq(externalLogins.provider, ExternalLoginProvider.Google),
        ),
      ),
  ])

  const emailVerified = user.emailVerifiedAt !== null
  const twoFactor = user.totpEnabledAt !== null
  const googleValue = Boolean(google)
  const hasPassword = user.passwordHash !== null

  return {
    emailVerified,
    pendingEmail,
    twoFactor,
    recoveryCodesLeft: user.recoveryCodes.length,
    google: googleValue,
    hasPassword,
  }
}

export interface CancelPendingEmailProps {
  transaction: Tx
  userId: string
}

/** Anuluje oczekującą zmianę e-maila; zwraca adres, na który czekała (albo null). */
export async function cancelPendingEmail(props: CancelPendingEmailProps) {
  const { transaction, userId } = props

  const rows = await transaction
    .update(authTokens)
    .set({ usedAt: new Date() })
    .where(
      and(
        eq(authTokens.userId, userId),
        eq(authTokens.purpose, AuthTokenPurpose.EmailChange),
        isNull(authTokens.usedAt),
      ),
    )
    .returning({ email: authTokens.newEmail })

  return rows.at(-1)?.email ?? null
}

export interface DisableTwoFactorProps {
  transaction: Tx
  userId: string
}

/** Wyłącza logowanie dwuetapowe razem z kodami zapasowymi. */
export function disableTwoFactor(props: DisableTwoFactorProps) {
  const { transaction, userId } = props

  return transaction
    .update(users)
    .set({
      totpSecret: null,
      totpEnabledAt: null,
      totpLastStep: null,
      recoveryCodes: [],
    })
    .where(eq(users.id, userId))
}

export interface SessionsOfProps {
  userId: string
  currentFamily: string | null
}

/** Zalogowane urządzenia konta; `currentHash` = refresh token bieżącego urządzenia. */
export async function sessionsOf(props: SessionsOfProps) {
  const { userId, currentFamily } = props

  const rows = await database
    .select()
    .from(refreshTokens)
    .where(eq(refreshTokens.userId, userId))
    .orderBy(asc(refreshTokens.createdAt))

  return activeSessions({ rows, currentFamily })
}

export interface RevokeSessionProps {
  transaction: Tx
  userId: string
  familyId: string
}

/** Wylogowuje jedno urządzenie (rodzinę refresh tokenów); true, jeśli było aktywne. */
export async function revokeSession(props: RevokeSessionProps) {
  const { transaction, userId, familyId } = props

  const rows = await transaction
    .update(refreshTokens)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(refreshTokens.userId, userId),
        eq(refreshTokens.familyId, familyId),
        isNull(refreshTokens.revokedAt),
      ),
    )
    .returning({ id: refreshTokens.id })

  return rows.length > 0
}
