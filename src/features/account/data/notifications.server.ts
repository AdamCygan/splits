import { randomInt } from 'node:crypto'
import { and, asc, desc, eq, gt, isNull } from 'drizzle-orm'
import type { Locale } from '#/i18n/config'
import { site } from '#/config/site'
import { verifyPassword } from '#/features/auth/data/passwords.server'
import { activeSessions } from '#/features/auth/data/sessions.server'
import { randomToken, sha256 } from '#/features/auth/data/tokens.server'
import {
  decryptSecret,
  hashRecoveryCode,
  verifyTotp,
} from '#/features/auth/data/totp.server'
import type { Tx } from '#/server/db/client'
import { database } from '#/server/db/client'
import {
  authTokens,
  externalLogins,
  refreshTokens,
  userSettings,
  users,
} from '#/server/db/schema'
import { accountEmail, sendEmail } from '#/server/email'
import { serverEnv } from '#/server/env'
import { ApiError } from '#/server/http/errors'
import { ErrorCode } from '#/shared/domain/error-code'

type UserRow = typeof users.$inferSelect

export const EMAIL_TOKEN_HOURS = 24

/** Język e-maili: z ustawień konta (domyślnie angielski). */
export async function localeOf(userId: string): Promise<Locale> {
  const [row] = await database
    .select({ locale: userSettings.locale })
    .from(userSettings)
    .where(eq(userSettings.userId, userId))

  return row?.locale === 'pl' ? 'pl' : 'en'
}

const link = (path: string) => `${serverEnv.appUrl}${path}`

/** E-mail o koncie z imieniem, linkiem do ustawień bezpieczeństwa i adresem wsparcia. */
export async function notify(
  user: Pick<UserRow, 'id' | 'email' | 'displayName' | 'isDemo'>,
  kind: Parameters<typeof accountEmail>[0],
  variables: Record<string, string> = {},
  to = user.email,
) {
  if (user.isDemo) {
    return
  }

  await sendEmail(
    accountEmail(kind, await localeOf(user.id), to, {
      name: user.displayName,
      link: link('/forgot-password'),
      support: site.supportEmail,
      ...variables,
    }),
  )
}

/** Link potwierdzający adres (rejestracja) albo nowy adres (zmiana e-maila), ważny 24 h. */
export async function sendEmailConfirmation(
  transaction: Tx,
  user: Pick<UserRow, 'id' | 'email' | 'displayName' | 'isDemo'>,
  newEmail: string | null,
) {
  // Poprzednie niewykorzystane linki tego rodzaju przestają działać.
  const purpose = newEmail ? 'email_change' : 'email_verification'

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
    tokenHash: sha256(token),
    newEmail,
    expiresAt: new Date(Date.now() + EMAIL_TOKEN_HOURS * 3_600_000),
  })
  const url = link(`/confirm-email?token=${token}`)
  if (newEmail) {
    await notify(user, 'emailChange', { link: url }, newEmail)
    await notify(user, 'emailChangeNotice', {
      email: newEmail,
      link: link('/app/settings/account'),
    })
  } else {
    await notify(user, 'verify', { link: url })
  }
}

/**
 * Kod drugiego kroku: 6 cyfr z aplikacji albo kod zapasowy (jednorazowy).
 * Zapisuje zużyty krok TOTP albo usuwa kod zapasowy; zwraca false przy złym kodzie.
 */
export async function useSecondFactor(
  transaction: Tx,
  user: UserRow,
  code: string,
): Promise<boolean> {
  if (!user.totpSecret) {
    return false
  }

  const step = verifyTotp(
    decryptSecret(user.totpSecret),
    code,
    user.totpLastStep,
  )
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

export interface IdentityProof {
  password?: string | null
  code?: string | null
}

/**
 * Potwierdzenie tożsamości przed zmianą wrażliwych ustawień: hasło (jeśli konto je ma)
 * i kod 2FA (jeśli włączone). Konto tylko z Google bez 2FA przechodzi samą sesją.
 */
export async function confirmIdentity(
  transaction: Tx,
  user: UserRow,
  input: IdentityProof,
) {
  const isWrongPassword =
    user.passwordHash &&
    !(await verifyPassword(input.password ?? '', user.passwordHash))
  if (isWrongPassword) {
    throw new ApiError('auth.wrong_password', ErrorCode.Validation, 'password')
  }

  const isWrongSecondFactor =
    user.totpEnabledAt &&
    !(await useSecondFactor(transaction, user, input.code ?? ''))
  if (isWrongSecondFactor) {
    throw new ApiError('auth.invalid_code', ErrorCode.Validation, 'code')
  }
}

export const DELETE_CODE_MINUTES = 15

/** Kod usunięcia konta nie musi być unikalny między kontami: haszujemy go z id konta. */
const deletionHash = (userId: string, code: string) =>
  sha256(`account_deletion:${userId}:${code}`)

/**
 * Kod do usunięcia konta (6 cyfr, ważny 15 minut) na adres konta. Wcześniejsze kody
 * przestają działać. Potwierdza, że usuwa właściciel skrzynki, także konta bez hasła.
 */
export async function sendDeletionCode(
  transaction: Tx,
  user: Pick<UserRow, 'id' | 'email' | 'displayName' | 'isDemo'>,
) {
  await transaction
    .update(authTokens)
    .set({ usedAt: new Date() })
    .where(
      and(
        eq(authTokens.userId, user.id),
        eq(authTokens.purpose, 'account_deletion'),
        isNull(authTokens.usedAt),
      ),
    )
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0')

  await transaction.insert(authTokens).values({
    userId: user.id,
    purpose: 'account_deletion',
    tokenHash: deletionHash(user.id, code),
    expiresAt: new Date(Date.now() + DELETE_CODE_MINUTES * 60_000),
  })
  await notify(user, 'deleteCode', {
    code,
    minutes: String(DELETE_CODE_MINUTES),
  })
}

/** Zużywa kod usunięcia konta; zły, zużyty albo przeterminowany kod = błąd pola `code`. */
export async function consumeDeletionCode(
  transaction: Tx,
  userId: string,
  code: string,
) {
  const [row] = await transaction
    .update(authTokens)
    .set({ usedAt: new Date() })
    .where(
      and(
        eq(authTokens.userId, userId),
        eq(authTokens.purpose, 'account_deletion'),
        eq(authTokens.tokenHash, deletionHash(userId, code.trim())),
        isNull(authTokens.usedAt),
        gt(authTokens.expiresAt, new Date()),
      ),
    )
    .returning({ id: authTokens.id })
  if (!row) {
    throw new ApiError('auth.invalid_delete_code', ErrorCode.Validation, 'code')
  }
}

/** Adres czekający na potwierdzenie (zmiana e-maila), jeśli link jeszcze działa. */
export async function pendingEmailOf(userId: string) {
  const [pending] = await database
    .select({ email: authTokens.newEmail })
    .from(authTokens)
    .where(
      and(
        eq(authTokens.userId, userId),
        eq(authTokens.purpose, 'email_change'),
        isNull(authTokens.usedAt),
        gt(authTokens.expiresAt, new Date()),
      ),
    )
    .orderBy(desc(authTokens.createdAt))
    .limit(1)

  return pending?.email ?? null
}

/** Stan bezpieczeństwa konta (ustawienia klienta i panel admina). */
export async function securityStatus(user: UserRow) {
  const [pendingEmail, [google]] = await Promise.all([
    pendingEmailOf(user.id),
    database
      .select({ id: externalLogins.providerUserId })
      .from(externalLogins)
      .where(
        and(
          eq(externalLogins.userId, user.id),
          eq(externalLogins.provider, 'google'),
        ),
      ),
  ])

  return {
    emailVerified: user.emailVerifiedAt !== null,
    pendingEmail,
    twoFactor: user.totpEnabledAt !== null,
    recoveryCodesLeft: user.recoveryCodes.length,
    google: Boolean(google),
    hasPassword: user.passwordHash !== null,
  }
}

/** Anuluje oczekującą zmianę e-maila; zwraca adres, na który czekała (albo null). */
export async function cancelPendingEmail(transaction: Tx, userId: string) {
  const rows = await transaction
    .update(authTokens)
    .set({ usedAt: new Date() })
    .where(
      and(
        eq(authTokens.userId, userId),
        eq(authTokens.purpose, 'email_change'),
        isNull(authTokens.usedAt),
      ),
    )
    .returning({ email: authTokens.newEmail })

  return rows.at(-1)?.email ?? null
}

/** Wyłącza logowanie dwuetapowe razem z kodami zapasowymi. */
export function disableTwoFactor(transaction: Tx, userId: string) {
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

/** Zalogowane urządzenia konta; `currentHash` = refresh token bieżącego urządzenia. */
export async function sessionsOf(userId: string, currentFamily: string | null) {
  const rows = await database
    .select()
    .from(refreshTokens)
    .where(eq(refreshTokens.userId, userId))
    .orderBy(asc(refreshTokens.createdAt))

  return activeSessions(rows, currentFamily)
}

/** Wylogowuje jedno urządzenie (rodzinę refresh tokenów); true, jeśli było aktywne. */
export async function revokeSession(
  transaction: Tx,
  userId: string,
  familyId: string,
) {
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
