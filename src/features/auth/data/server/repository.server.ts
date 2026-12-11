import type {
  demoInput,
  emailInput,
  loginInput,
  mfaLoginInput,
  registerInput,
  resetInput,
  tokenInput,
} from './inputs.server'

import { toUser } from './mappers.server'

import {
  burnPasswordCheck,
  hashPassword,
  verifyPassword,
} from './passwords.server'

import {
  ACCESS_TOKEN_MINUTES,
  issueRefreshToken,
  randomToken,
  revokeAllSessions,
  revokeToken,
  rotateRefreshToken,
  sha,
  signAccessToken,
  signMfaToken,
  verifyMfaToken,
} from './tokens.server'

import type { ClientMeta } from './tokens.server'

import { createAccountData } from './workspace.server'

import type { requestMeta } from '../../controllers/http.server'

import {
  notify,
  sendEmailConfirmation,
  useSecondFactor,
} from '#/features/account/data/server/notifications.server'

import type { AuthSession } from '#/features/auth/data/dto'

import { USERNAME_RE } from '#/features/task-types/domain/rules'

import type { Locale } from '#/i18n/config'

import { database } from '#/server/db/client'

import type { Tx } from '#/server/db/client'

import {
  authTokens,
  externalLogins,
  refreshTokens,
  users,
  AuthTokenPurpose,
} from '#/server/db/schema'

import { passwordResetEmail, sendEmail, EmailKind } from '#/server/email'

import { serverEnv } from '#/server/env'

import { ApiError, conflict } from '#/server/http/errors'

import { timezone as timezoneSchema } from '#/server/http/inputs'

import { rateLimit, resetRateLimit } from '#/server/http/rate-limit'

import { runMaintenance } from '#/server/maintenance'

import { and, eq, gt, inArray, isNull, ne, or, sql } from 'drizzle-orm'

import { randomUUID } from 'node:crypto'

import type { z } from 'zod'
import { ErrorCode } from '#/shared/domain/error-code'
import { Role, isAdmin, withRole } from '#/shared/domain/roles'
import { PlanCode } from '#/features/auth/data/dto'
import { ErrorReason } from '#/shared/domain/error-reason'
import { ExternalLoginProvider } from '#/features/auth/domain/external-login'

export const MAX_FAILED_LOGINS = 10

export const LOCKOUT_MINUTES = 15

export const RESET_TOKEN_MINUTES = 60

/** Górny limit żywych kont demo: chroni bazę przed zalaniem. */
export const DEMO_MAX_ACCOUNTS = 500

export interface LowerProps {
  value: string
}

export const lower = (props: LowerProps) => {
  const { value } = props

  return value.trim().toLowerCase()
}

export interface IsOwnerProps {
  user: Pick<typeof users.$inferSelect, 'email' | 'emailVerifiedAt' | 'isDemo'>
}

/** Czy konto należy do właściciela aplikacji (ADMIN_EMAILS) i ma potwierdzony adres. */
export const isOwner = (props: IsOwnerProps) => {
  const { user } = props

  return (
    !user.isDemo &&
    user.emailVerifiedAt !== null &&
    serverEnv.adminEmails.has(user.email.toLowerCase())
  )
}

export interface PromoteOwnerProps {
  transaction: Tx
  user: typeof users.$inferSelect
}

/**
 * Właściciel dostaje rolę admina przy logowaniu i odświeżeniu sesji. Tylko z potwierdzonym
 * adresem (Google albo hasło ustawione z linku z e-maila): rejestracja nie sprawdza adresu,
 * więc bez tego obcy mógłby założyć konto na e-mail właściciela i przejąć panel.
 */
export async function promoteOwner(props: PromoteOwnerProps) {
  const { transaction, user } = props

  const needsNoPromotion = isAdmin({ roles: user.roles }) || !isOwner({ user })
  if (needsNoPromotion) {
    return user
  }

  const [promoted] = await transaction
    .update(users)
    .set({
      roles: withRole({ roles: user.roles, role: Role.Admin, enabled: true }),
    })
    .where(eq(users.id, user.id))
    .returning()

  return promoted ?? user
}

export interface OpenedSession {
  /** Odpowiedź dla przeglądarki: bez tokenów, tylko konto i czas życia sesji. */
  session: AuthSession
  /** Oba tokeny idą wyłącznie do ciasteczek httpOnly (ustawia je trasa). */
  accessToken: string
  refreshToken: string
}

interface SessionForProps {
  user: typeof users.$inferSelect
  familyId: string
  refreshToken: string
}

async function sessionFor(props: SessionForProps): Promise<OpenedSession> {
  const { user, familyId, refreshToken } = props

  const access = await signAccessToken({ userId: user.id, sessionId: familyId })

  return {
    session: {
      expiresAt: access.expiresAt.toISOString(),
      expiresIn: ACCESS_TOKEN_MINUTES * 60,
      user: toUser({ userRow: user }),
    },
    accessToken: access.token,
    refreshToken,
  }
}

export interface OpenSessionProps {
  transaction: Tx
  account: typeof users.$inferSelect
  meta: ClientMeta
}

/** Nowa sesja: refresh token w bazie i krótki access token (konto właściciela dostaje rolę admina). */
export async function openSession(
  props: OpenSessionProps,
): Promise<OpenedSession> {
  const { transaction, account, meta } = props

  const user = await promoteOwner({ transaction, user: account })
  const familyId = randomUUID()
  const refreshToken = await issueRefreshToken({
    transaction,
    userId: user.id,
    meta,
    familyId,
  })

  return sessionFor({ user, familyId, refreshToken })
}

export interface FindUserByLoginProps {
  transaction: Tx
  login: string
}

export async function findUserByLogin(props: FindUserByLoginProps) {
  const { transaction, login } = props

  const key = lower({ value: login })
  const [user] = await transaction
    .select()
    .from(users)
    .where(
      or(
        eq(sql`lower(${users.username})`, key),
        eq(sql`lower(${users.email})`, key),
      ),
    )

  return user
}

export interface AssertAvailableProps {
  transaction: Tx
  username: string
  email: string
}

export async function assertAvailable(props: AssertAvailableProps) {
  const { transaction, username, email } = props

  const [byName] = await transaction
    .select({ id: users.id })
    .from(users)
    .where(eq(sql`lower(${users.username})`, lower({ value: username })))
  if (byName) {
    throw conflict({ reason: ErrorReason.AuthUsernameTaken, field: 'username' })
  }

  const [byEmail] = await transaction
    .select({ id: users.id })
    .from(users)
    .where(eq(sql`lower(${users.email})`, lower({ value: email })))
  if (byEmail) {
    throw conflict({ reason: ErrorReason.AuthEmailTaken, field: 'email' })
  }
}

export interface NewAccount {
  username: string
  email: string
  displayName: string
  passwordHash: string | null
  locale: Locale
  timezone: string
  emailVerified?: boolean
  withSamples?: boolean
  /** Konto demo: plan Pro na czas pokazu, usuwane po 24 h. */
  demo?: boolean
}

export interface CreateAccountProps {
  transaction: Tx
  input: NewAccount
}

/** Tworzy konto z danymi startowymi; używane przez rejestrację, Google i testy e2e. */
export async function createAccount(props: CreateAccountProps) {
  const { transaction, input } = props

  const emailVerifiedAt = input.emailVerified ? new Date() : null
  const passwordChangedAt = input.passwordHash ? new Date() : null
  const optionalIsDemoFields = input.demo
    ? { isDemo: true, plan: PlanCode.Pro }
    : {}

  const [user] = await transaction
    .insert(users)
    .values({
      username: input.username,
      email: input.email.trim(),
      displayName: input.displayName.slice(0, 80),
      passwordHash: input.passwordHash,
      emailVerifiedAt,
      passwordChangedAt,
      lastLoginAt: new Date(),
      ...optionalIsDemoFields,
    })
    .returning()

  await createAccountData({
    transaction,
    userId: user!.id,
    locale: input.locale,
    timezone: input.timezone,
    withSamples: input.withSamples,
  })

  return user!
}

export interface UniqueUsernameProps {
  transaction: Tx
  email: string
}

export async function uniqueUsername(props: UniqueUsernameProps) {
  const { transaction, email } = props

  const base =
    email
      .split('@')[0]!
      .replace(/[^A-Za-z0-9._-]/g, '')
      .replace(/^[^A-Za-z0-9]+/, '')
      .slice(0, 24) || 'user'
  const isLongEnough = base.length >= 3

  const stem = isLongEnough ? base : `${base}user`

  for (let index = 0; index < 20; index++) {
    const noIndex = index === 0

    const candidate = noIndex
      ? stem
      : `${stem}${Math.floor(Math.random() * 9000) + 1000}`
    const isInvalidUsername = !USERNAME_RE.test(candidate)
    if (isInvalidUsername) {
      continue
    }

    const [taken] = await transaction
      .select({ id: users.id })
      .from(users)
      .where(eq(sql`lower(${users.username})`, candidate.toLowerCase()))
    if (!taken) {
      return candidate
    }
  }

  return `user${randomUUID().replace(/-/g, '').slice(0, 12)}`
}

export interface GoogleClaims {
  sub: string
  email?: string
  email_verified?: boolean
  name?: string
}

export interface GoogleOutcome {
  /** Konto zablokowane przez administratora. */
  blocked: boolean
  /** Konto z 2FA: kod wpisuje się na stronie logowania. */
  mfaToken?: string
  opened?: OpenedSession
}

export interface VerifiedGoogleClaims extends GoogleClaims {
  email: string
}

export interface SignInWithGoogleProps {
  claims: VerifiedGoogleClaims
  locale: Locale
  timeZone: string
  meta: ClientMeta
}

/**
 * Logowanie Google: powiązane konto, konto z tym samym adresem (przejęte, jeśli adres był
 * niepotwierdzony) albo nowe konto. Sesja tylko bez blokady i bez 2FA.
 */
export async function signInWithGoogle(props: SignInWithGoogleProps) {
  const { claims, locale, timeZone, meta } = props

  const email = claims.email
  const outcome: GoogleOutcome = { blocked: false }

  await database.transaction(async (transaction) => {
    const [link] = await transaction
      .select({ userId: externalLogins.userId })
      .from(externalLogins)
      .where(
        and(
          eq(externalLogins.provider, ExternalLoginProvider.Google),
          eq(externalLogins.providerUserId, claims.sub),
        ),
      )
    let user = link
      ? (
          await transaction
            .select()
            .from(users)
            .where(eq(users.id, link.userId))
        )[0]
      : undefined
    if (!user) {
      // Konto z tym samym (zweryfikowanym przez Google) adresem dostaje powiązanie z Google.
      user = (
        await transaction
          .select()
          .from(users)
          .where(eq(sql`lower(${users.email})`, lower({ value: email })))
      )[0]
      // Konto z niepotwierdzonym adresem mógł założyć ktoś obcy, znając tylko e-mail:
      // właściciel adresu (Google to potwierdził) przejmuje je bez cudzego hasła, 2FA i sesji.
      const unverifiedUser = user?.emailVerifiedAt ? undefined : user
      if (unverifiedUser) {
        await revokeAllSessions({ transaction, userId: unverifiedUser.id })
        ;[user] = await transaction
          .update(users)
          .set({
            passwordHash: null,
            totpSecret: null,
            totpEnabledAt: null,
            recoveryCodes: [],
            emailVerifiedAt: new Date(),
          })
          .where(eq(users.id, unverifiedUser.id))
          .returning()
      }

      const hasSuccess = timezoneSchema.safeParse(timeZone).success

      const timezone = hasSuccess ? timeZone : 'UTC'

      user ??= await createAccount({
        transaction,
        input: {
          username: await uniqueUsername({ transaction, email }),
          email,
          displayName: claims.name?.trim() || email.split('@')[0]!,
          passwordHash: null,
          locale,
          timezone: timezone,
          emailVerified: true,
        },
      })
      await transaction
        .insert(externalLogins)
        .values({
          provider: ExternalLoginProvider.Google,
          providerUserId: claims.sub,
          userId: user.id,
        })
        .onConflictDoNothing()
    }

    if (user.disabledAt) {
      outcome.blocked = true

      return
    }

    // 2FA: Google potwierdził tożsamość, ale kod z aplikacji wpisuje się na stronie logowania.
    if (user.totpEnabledAt) {
      outcome.mfaToken = await signMfaToken({ userId: user.id })

      return
    }

    const [fresh] = await transaction
      .update(users)
      .set({
        lastLoginAt: new Date(),
        emailVerifiedAt: user.emailVerifiedAt ?? new Date(),
      })
      .where(eq(users.id, user.id))
      .returning()

    outcome.opened = await openSession({ transaction, account: fresh!, meta })
  })

  return outcome
}

export interface RefreshSessionProps {
  token: string
  meta: ClientMeta
}

/** Nowy refresh token w miejsce starego (rotacja); null = sesja wygasła, odwołana albo konto zablokowane. */
export async function refreshSession(
  props: RefreshSessionProps,
): Promise<OpenedSession | null> {
  const { token, meta } = props

  return database.transaction(async (transaction) => {
    const rotated = await rotateRefreshToken({ transaction, token, meta })
    if (!rotated.ok) {
      return null
    }

    const [found] = await transaction
      .select()
      .from(users)
      .where(eq(users.id, rotated.userId))
    const isMissingOrDisabled = !found || found.disabledAt
    if (isMissingOrDisabled) {
      return null
    }

    const user = await promoteOwner({ transaction, user: found })

    return sessionFor({
      user,
      familyId: rotated.familyId,
      refreshToken: rotated.token,
    })
  })
}

export interface RegisterAccountProps {
  meta: ReturnType<typeof requestMeta>
  input: z.infer<typeof registerInput>
}

export async function registerAccount(props: RegisterAccountProps) {
  const { meta, input } = props

  const passwordHash = await hashPassword({ password: input.password })
  const session = await database.transaction(async (transaction) => {
    await assertAvailable({
      transaction,
      username: input.username,
      email: input.email,
    })
    const user = await createAccount({
      transaction,
      input: {
        username: input.username,
        email: input.email,
        displayName: input.username,
        passwordHash,
        locale: input.locale,
        timezone: input.timezone ?? 'UTC',
      },
    })

    // Link potwierdzający adres: bez tego reset hasła i e-maile mogłyby trafiać do obcych.
    await sendEmailConfirmation({ transaction, user, newEmail: null })

    return openSession({ transaction, account: user, meta })
  })

  return session
}

export interface CreateDemoAccountProps {
  meta: ReturnType<typeof requestMeta>
  input: z.infer<typeof demoInput>
}

/**
 * Konto demo bez rejestracji: jednorazowe konto z przykładowymi danymi i planem Pro.
 * Nie ma hasła ani prawdziwego adresu, nie może kupować ani zmieniać danych konta,
 * a po 24 h jest usuwane (src/server/maintenance.ts).
 */
export async function createDemoAccount(props: CreateDemoAccountProps) {
  const { meta, input } = props

  const hasFreeSlot = async () =>
    (await database.$count(users, eq(users.isDemo, true))) < DEMO_MAX_ACCOUNTS
  const isDemoFull = !(await hasFreeSlot())
  if (isDemoFull) {
    await runMaintenance()
    const isStillFull = !(await hasFreeSlot())
    if (isStillFull) {
      throw new ApiError(ErrorReason.DemoUnavailable, ErrorCode.Unavailable)
    }
  }

  const id = randomUUID().replace(/-/g, '').slice(0, 10)
  const session = await database.transaction(async (transaction) => {
    const user = await createAccount({
      transaction,
      input: {
        username: `demo-${id}`,
        email: `demo-${id}@demo.invalid`,
        // Ta sama nazwa w obu językach: demo otwarte po polsku i przełączone na angielski nie zostaje z „Konto demo”.
        displayName: 'Demo',
        passwordHash: null,
        locale: input.locale,
        timezone: input.timezone ?? 'UTC',
        withSamples: true,
        demo: true,
      },
    })

    return openSession({ transaction, account: user, meta })
  })

  return session
}

export interface LoginWithPasswordProps {
  meta: ReturnType<typeof requestMeta>
  input: z.infer<typeof loginInput>
}

export async function loginWithPassword(props: LoginWithPasswordProps) {
  const { meta, input } = props

  const user = await findUserByLogin({
    transaction: database,
    login: input.login,
  })
  if (!user?.passwordHash) {
    await burnPasswordCheck({ password: input.password })
    throw new ApiError(
      ErrorReason.AuthInvalidCredentials,
      ErrorCode.Unauthorized,
    )
  }

  const isLockedOut =
    user.lockoutUntil && user.lockoutUntil.getTime() > Date.now()
  if (isLockedOut) {
    throw new ApiError(ErrorReason.AuthTooManyAttempts, ErrorCode.RateLimited)
  }

  const isWrongPassword = !(await verifyPassword({
    password: input.password,
    stored: user.passwordHash,
  }))
  if (isWrongPassword) {
    const failed = user.failedLoginCount + 1

    const locksAccount = failed >= MAX_FAILED_LOGINS

    const lockoutChange = locksAccount
      ? {
          failedLoginCount: 0,
          lockoutUntil: new Date(Date.now() + LOCKOUT_MINUTES * 60_000),
        }
      : { failedLoginCount: failed }

    await database.update(users).set(lockoutChange).where(eq(users.id, user.id))
    throw new ApiError(
      ErrorReason.AuthInvalidCredentials,
      ErrorCode.Unauthorized,
    )
  }

  resetRateLimit({ key: `login:${lower({ value: input.login })}` })

  // Dopiero po poprawnym haśle: odpowiedź nie zdradza obcym, że konto istnieje i jest zablokowane.
  if (user.disabledAt) {
    throw new ApiError(ErrorReason.AuthAccountDisabled, ErrorCode.Forbidden)
  }

  // 2FA: hasło się zgadza, ale sesja dopiero po kodzie z aplikacji (bilet ważny 5 min).
  if (user.totpEnabledAt) {
    await database
      .update(users)
      .set({ failedLoginCount: 0, lockoutUntil: null })
      .where(eq(users.id, user.id))

    const mfaToken = await signMfaToken({ userId: user.id })

    return {
      mfaRequired: true,
      mfaToken,
    }
  }

  const session = await database.transaction(async (transaction) => {
    const [fresh] = await transaction
      .update(users)
      .set({
        failedLoginCount: 0,
        lockoutUntil: null,
        lastLoginAt: new Date(),
      })
      .where(eq(users.id, user.id))
      .returning()

    return openSession({ transaction, account: fresh!, meta })
  })

  return session
}

export interface LoginWithSecondFactorProps {
  meta: ReturnType<typeof requestMeta>
  input: z.infer<typeof mfaLoginInput>
}

/** Drugi krok logowania: bilet z pierwszego kroku + kod z aplikacji albo kod zapasowy. */
export async function loginWithSecondFactor(props: LoginWithSecondFactorProps) {
  const { meta, input } = props

  const userId = await verifyMfaToken({ token: input.mfaToken })
  if (!userId) {
    throw new ApiError(ErrorReason.AuthMfaExpired, ErrorCode.Unauthorized)
  }

  rateLimit({ key: `mfa:${userId}`, max: 8, windowMs: 15 * 60_000 })
  const session = await database.transaction(async (transaction) => {
    const [user] = await transaction
      .select()
      .from(users)
      .where(eq(users.id, userId))
    if (!user?.totpEnabledAt) {
      throw new ApiError(ErrorReason.AuthMfaExpired, ErrorCode.Unauthorized)
    }

    if (user.disabledAt) {
      throw new ApiError(ErrorReason.AuthAccountDisabled, ErrorCode.Forbidden)
    }

    const isWrongSecondFactor = !(await useSecondFactor({
      transaction,
      user,
      code: input.code,
    }))
    if (isWrongSecondFactor) {
      throw new ApiError(
        ErrorReason.AuthInvalidCode,
        ErrorCode.Validation,
        'code',
      )
    }

    const [fresh] = await transaction
      .update(users)
      .set({ lastLoginAt: new Date() })
      .where(eq(users.id, user.id))
      .returning()

    return openSession({ transaction, account: fresh!, meta })
  })

  resetRateLimit({ key: `mfa:${userId}` })

  return session
}

export interface ConfirmEmailProps {
  token: z.infer<typeof tokenInput>['token']
}

/** Link z e-maila: potwierdzenie adresu po rejestracji albo nowego adresu po zmianie. */
export async function confirmEmail(props: ConfirmEmailProps) {
  const { token } = props

  const result = await database.transaction(async (transaction) => {
    const [row] = await transaction
      .update(authTokens)
      .set({ usedAt: new Date() })
      .where(
        and(
          eq(authTokens.tokenHash, sha({ value: token })),
          inArray(authTokens.purpose, [
            AuthTokenPurpose.EmailVerification,
            AuthTokenPurpose.EmailChange,
          ]),
          isNull(authTokens.usedAt),
          gt(authTokens.expiresAt, new Date()),
        ),
      )
      .returning()
    if (!row) {
      return null
    }

    const [user] = await transaction
      .select()
      .from(users)
      .where(eq(users.id, row.userId))
    if (!user) {
      return null
    }

    const isEmailVerification =
      row.purpose === AuthTokenPurpose.EmailVerification
    if (isEmailVerification) {
      // Link do starego adresu po zmianie e-maila nie potwierdza nowego.
      await transaction
        .update(users)
        .set({ emailVerifiedAt: user.emailVerifiedAt ?? new Date() })
        .where(eq(users.id, user.id))

      return { kind: 'verified' as const, user, oldEmail: null }
    }

    const newEmail = row.newEmail!
    const [taken] = await transaction
      .select({ id: users.id })
      .from(users)
      .where(
        and(
          eq(sql`lower(${users.email})`, lower({ value: newEmail })),
          ne(users.id, user.id),
        ),
      )
    if (taken) {
      throw conflict({ reason: ErrorReason.AuthEmailTaken, field: 'email' })
    }

    await transaction
      .update(users)
      .set({ email: newEmail, emailVerifiedAt: new Date() })
      .where(eq(users.id, user.id))

    return { kind: 'changed' as const, user, oldEmail: user.email }
  })
  if (!result) {
    throw new ApiError(
      ErrorReason.AuthEmailLinkInvalid,
      ErrorCode.Validation,
      'token',
    )
  }

  if (result.oldEmail) {
    const email = (
      await database.select().from(users).where(eq(users.id, result.user.id))
    )[0]!.email

    await notify({
      user: result.user,
      kind: EmailKind.EmailChanged,
      variables: { email },
      to: result.oldEmail,
    })
  }

  return { kind: result.kind }
}

export interface RequestPasswordResetProps {
  email: z.infer<typeof emailInput>['email']
  locale: Locale
}

export async function requestPasswordReset(props: RequestPasswordResetProps) {
  const { email, locale } = props

  const user = await findUserByLogin({ transaction: database, login: email })
  // Zawsze 204: odpowiedź nie zdradza, czy konto z tym adresem istnieje.
  const isSameEmail =
    user && lower({ value: user.email }) === lower({ value: email })
  if (isSameEmail) {
    const token = randomToken()

    await database.insert(authTokens).values({
      userId: user.id,
      purpose: AuthTokenPurpose.PasswordReset,
      tokenHash: sha({ value: token }),
      expiresAt: new Date(Date.now() + RESET_TOKEN_MINUTES * 60_000),
    })
    await sendEmail({
      email: passwordResetEmail({
        locale,
        to: user.email,
        name: user.displayName,
        link: `${serverEnv.appUrl}/reset-password?token=${token}`,
      }),
    })
  }

  return
}

export interface ResetPasswordProps {
  input: z.infer<typeof resetInput>
}

export async function resetPassword(props: ResetPasswordProps) {
  const { input } = props

  const passwordHash = await hashPassword({ password: input.password })
  const done = await database.transaction(async (transaction) => {
    const [row] = await transaction
      .update(authTokens)
      .set({ usedAt: new Date() })
      .where(
        and(
          eq(authTokens.tokenHash, sha({ value: input.token })),
          eq(authTokens.purpose, AuthTokenPurpose.PasswordReset),
          isNull(authTokens.usedAt),
          gt(authTokens.expiresAt, new Date()),
        ),
      )
      .returning()
    if (!row) {
      return false
    }

    const [owner] = await transaction
      .update(users)
      .set({
        passwordHash,
        passwordChangedAt: new Date(),
        failedLoginCount: 0,
        lockoutUntil: null,
        // Link przyszedł na ten adres, więc adres jest potwierdzony.
        emailVerifiedAt: sql`coalesce(${users.emailVerifiedAt}, now())`,
      })
      .where(eq(users.id, row.userId))
      .returning()

    // Nowe hasło = wylogowanie ze wszystkich urządzeń.
    await transaction
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(refreshTokens.userId, row.userId),
          isNull(refreshTokens.revokedAt),
        ),
      )

    return owner ?? true
  })
  if (!done) {
    throw new ApiError(
      ErrorReason.AuthResetInvalid,
      ErrorCode.Validation,
      'token',
    )
  }

  const hasUserToNotify = typeof done === 'object'
  if (hasUserToNotify) {
    await notify({ user: done, kind: EmailKind.PasswordChanged })
  }

  return
}

export interface EndSessionProps {
  token: string
}

/** Wylogowanie: odwołanie refresh tokenu tego urządzenia. */
export async function endSession(props: EndSessionProps) {
  const { token } = props

  await revokeToken({ transaction: database, token })
}
