import { eq, and, asc, ne, sql } from 'drizzle-orm'

import { cutAccess } from '#/features/auth/data/server/access.server'

import {
  hashPassword,
  verifyPassword,
} from '#/features/auth/data/server/passwords.server'

import { revokeOtherSessions } from '#/features/auth/data/server/tokens.server'

import {
  encryptSecret,
  hashRecoveryCode,
  verifyTotp,
  newTotpSecret,
  otpauthUrl,
} from '#/features/auth/data/server/totp.server'

import { database } from '#/server/db/client'

import { users } from '#/server/db/schema'

import { ApiError, conflict } from '#/server/http/errors'

import type {
  deleteAccountInput,
  emailChangeInput,
  identityInput,
  passwordChangeInput,
  profileInput,
  totpEnableInput,
} from './inputs.server'

import { rateLimit } from '#/server/http/rate-limit'

import { billingEnabled } from '#/features/billing/data/server/stripe.server'

import { cancelSubscriptionsFor } from '#/features/billing/data/server/cancel.server'

import { toUser } from '#/features/auth/data/server/mappers.server'

import {
  consumeDeletionCode,
  notify,
  confirmIdentity,
  disableTwoFactor,
  sendEmailConfirmation,
  cancelPendingEmail,
  revokeSession,
  sendDeletionCode,
  sessionsOf,
} from './notifications.server'

import type { z } from 'zod'

import * as schema from '#/server/db/schema'
import { ErrorCode } from '#/shared/domain/error-code'
import { EmailKind } from '#/server/email'
import { ErrorReason } from '#/shared/domain/error-reason'

export interface OwnedRow {
  userId: unknown
}

export interface CurrentUserProps {
  userId: string
}

export async function currentUser(props: CurrentUserProps) {
  const { userId } = props

  const [user] = await database.select().from(users).where(eq(users.id, userId))
  if (!user) {
    throw new ApiError(ErrorReason.AuthNoSession, ErrorCode.Unauthorized)
  }

  return user
}

export interface DemoFlag {
  isDemo: boolean
}

export interface AssertNotDemoProps {
  user: DemoFlag
}

/** Konto demo jest tylko do oglądania aplikacji: bez zmian danych konta i bez płatności. */
export function assertNotDemo(props: AssertNotDemoProps) {
  const { user } = props

  if (user.isDemo) {
    throw new ApiError(ErrorReason.DemoRestricted, ErrorCode.Forbidden)
  }
}

export interface UpdateProfileProps {
  userId: string
  input: z.infer<typeof profileInput>
}

export async function updateProfile(props: UpdateProfileProps) {
  const { userId, input } = props

  assertNotDemo({ user: await currentUser({ userId }) })
  const [user] = await database
    .update(users)
    .set({ displayName: input.displayName })
    .where(eq(users.id, userId))
    .returning()

  return toUser({ userRow: user! })
}

export interface CancelEmailChangeProps {
  userId: string
}

/** Rezygnacja ze zmiany e-maila (link przestaje działać). */
export async function cancelEmailChange(props: CancelEmailChangeProps) {
  const { userId } = props

  await database.transaction((transaction) =>
    cancelPendingEmail({ transaction, userId }),
  )

  return
}

export interface ResendVerificationProps {
  userId: string
}

/** Ponowne wysłanie linku potwierdzającego adres. */
export async function resendVerification(props: ResendVerificationProps) {
  const { userId } = props

  rateLimit({ key: `verify-resend:${userId}`, max: 3, windowMs: 60 * 60_000 })
  const user = await currentUser({ userId })

  assertNotDemo({ user })

  if (user.emailVerifiedAt) {
    throw new ApiError(ErrorReason.AuthAlreadyVerified, ErrorCode.Conflict)
  }

  await database.transaction((transaction) =>
    sendEmailConfirmation({ transaction, user, newEmail: null }),
  )

  return
}

export interface SetupTwoFactorProps {
  user: Awaited<ReturnType<typeof currentUser>>
}

/** Początek włączania 2FA: nowy sekret do zeskanowania (zapisuje się dopiero po kodzie). */
export function setupTwoFactor(props: SetupTwoFactorProps) {
  const { user } = props

  assertNotDemo({ user })
  const secret = newTotpSecret()

  const otpauthUrlValue = otpauthUrl({ secret, account: user.email })

  return { secret, otpauthUrl: otpauthUrlValue }
}

export interface ListSessionsProps {
  userId: string
  sessionId: string | null
}

/** Urządzenia z aktywną sesją (rodziny refresh tokenów), bieżące oznaczone. */
export async function listSessions(props: ListSessionsProps) {
  const { userId, sessionId } = props

  return await sessionsOf({ userId, currentFamily: sessionId })
}

export interface RevokeOwnSessionProps {
  userId: string
  id: string
}

/** Wylogowanie jednego urządzenia. */
export async function revokeOwnSession(props: RevokeOwnSessionProps) {
  const { userId, id } = props

  await database.transaction((transaction) =>
    revokeSession({ transaction, userId, familyId: id }),
  )

  return
}

export interface SendDeleteCodeProps {
  userId: string
}

/** Kod do usunięcia konta na adres konta (konto demo usuwa się samo po 24 h). */
export async function sendDeleteCode(props: SendDeleteCodeProps) {
  const { userId } = props

  rateLimit({ key: `delete-code:${userId}`, max: 5, windowMs: 60 * 60_000 })
  const user = await currentUser({ userId })

  assertNotDemo({ user })
  await database.transaction((transaction) =>
    sendDeletionCode({ transaction, user }),
  )

  return
}

export interface ExportAccountProps {
  userId: string
}

export interface OwnProps<T extends OwnedRow> {
  rows: Array<T>
}

/**
 * Eksport wszystkich danych konta do pliku JSON (prawo do przenoszenia danych, RODO art. 20).
 * Bez haseł, tokenów i identyfikatorów Stripe.
 */
export async function exportAccount(props: ExportAccountProps) {
  const { userId } = props

  const user = await currentUser({ userId })

  const own = <T extends OwnedRow>(props: OwnProps<T>) => {
    const { rows } = props

    return rows.map(({ userId: _owner, ...rest }) => rest)
  }

  const [
    settings,
    scale,
    types,
    statuses,
    cadence,
    sprints,
    projects,
    tags,
    templates,
    entries,
    subscriptions,
    daysOff,
    breaks,
    workSessions,
    workspaces,
    workspaceSettings,
  ] = await Promise.all([
    database
      .select()
      .from(schema.userSettings)
      .where(eq(schema.userSettings.userId, userId)),
    database
      .select()
      .from(schema.storyPointScale)
      .where(eq(schema.storyPointScale.userId, userId)),
    database
      .select()
      .from(schema.taskTypes)
      .where(eq(schema.taskTypes.userId, userId)),
    database
      .select()
      .from(schema.taskStatuses)
      .where(eq(schema.taskStatuses.userId, userId)),
    database
      .select()
      .from(schema.sprintCadences)
      .where(eq(schema.sprintCadences.userId, userId)),
    database
      .select()
      .from(schema.sprints)
      .where(eq(schema.sprints.userId, userId))
      .orderBy(asc(schema.sprints.startsOn)),
    database
      .select()
      .from(schema.projects)
      .where(eq(schema.projects.userId, userId)),
    database.select().from(schema.tags).where(eq(schema.tags.userId, userId)),
    database
      .select()
      .from(schema.quickTemplates)
      .where(eq(schema.quickTemplates.userId, userId)),
    database
      .select()
      .from(schema.timeEntries)
      .where(eq(schema.timeEntries.userId, userId))
      .orderBy(
        asc(schema.timeEntries.workDate),
        asc(schema.timeEntries.createdAt),
      ),
    database
      .select({
        status: schema.subscriptions.status,
        plan: schema.subscriptions.plan,
        currentPeriodEnd: schema.subscriptions.currentPeriodEnd,
        cancelAtPeriodEnd: schema.subscriptions.cancelAtPeriodEnd,
        createdAt: schema.subscriptions.createdAt,
      })
      .from(schema.subscriptions)
      .where(eq(schema.subscriptions.userId, userId)),
    database
      .select()
      .from(schema.daysOff)
      .where(eq(schema.daysOff.userId, userId))
      .orderBy(asc(schema.daysOff.date)),
    database
      .select()
      .from(schema.breaks)
      .where(eq(schema.breaks.userId, userId))
      .orderBy(asc(schema.breaks.workDate), asc(schema.breaks.createdAt)),
    database
      .select()
      .from(schema.workSessions)
      .where(eq(schema.workSessions.userId, userId))
      .orderBy(
        asc(schema.workSessions.workDate),
        asc(schema.workSessions.startTime),
      ),
    database
      .select()
      .from(schema.workspaces)
      .where(eq(schema.workspaces.userId, userId))
      .orderBy(
        asc(schema.workspaces.sortOrder),
        asc(schema.workspaces.createdAt),
      ),
    database
      .select()
      .from(schema.workspaceSettings)
      .where(eq(schema.workspaceSettings.userId, userId)),
  ])

  const exportedAt = new Date().toISOString()
  const settingsValue = own({ rows: settings })[0] ?? null
  const workspacesValue = own({ rows: workspaces })
  const workspaceSettingsValue = own({ rows: workspaceSettings })
  const storyPointScale = own({ rows: scale })
  const taskTypes = own({ rows: types })
  const taskStatuses = own({ rows: statuses })
  const sprintCadences = own({ rows: cadence })
  const sprintsValue = own({ rows: sprints })
  const projectsValue = own({ rows: projects })
  const tagsValue = own({ rows: tags })
  const quickTemplates = own({ rows: templates })
  const timeEntries = own({ rows: entries })
  const daysOffValue = own({ rows: daysOff })
  const breaksValue = own({ rows: breaks })
  const workSessionsValue = own({ rows: workSessions })

  return {
    format: 'splits-export',
    version: 2,
    exportedAt,
    account: {
      username: user.username,
      email: user.email,
      displayName: user.displayName,
      plan: user.plan,
      createdAt: user.createdAt,
      lastLoginAt: user.lastLoginAt,
    },
    settings: settingsValue,
    // Każdy wiersz niżej ma workspaceId: przestrzeń, do której należy.
    workspaces: workspacesValue,
    workspaceSettings: workspaceSettingsValue,
    storyPointScale,
    taskTypes,
    taskStatuses,
    sprintCadences,
    sprints: sprintsValue,
    projects: projectsValue,
    tags: tagsValue,
    quickTemplates,
    timeEntries,
    daysOff: daysOffValue,
    breaks: breaksValue,
    workSessions: workSessionsValue,
    subscriptions,
  }
}

export interface RequestEmailChangeProps {
  userId: string
  input: z.infer<typeof emailChangeInput>
  email: string
}

/**
 * Zmiana e-maila: hasło (i kod 2FA, jeśli włączone), potem link na nowy adres.
 * Adres zmienia się dopiero po kliknięciu, stary dostaje ostrzeżenie.
 */
export async function requestEmailChange(props: RequestEmailChangeProps) {
  const { userId, input, email } = props

  await database.transaction(async (transaction) => {
    const user = await currentUser({ userId })

    assertNotDemo({ user })
    await confirmIdentity({ transaction, user, input })
    const isSameEmail = email.toLowerCase() === user.email.toLowerCase()
    if (isSameEmail) {
      throw new ApiError(
        ErrorReason.AuthEmailSame,
        ErrorCode.Validation,
        'email',
      )
    }

    const [taken] = await transaction
      .select({ id: users.id })
      .from(users)
      .where(
        and(
          eq(sql`lower(${users.email})`, email.toLowerCase()),
          ne(users.id, userId),
        ),
      )
    if (taken) {
      throw conflict({ reason: ErrorReason.AuthEmailTaken, field: 'email' })
    }

    await sendEmailConfirmation({ transaction, user, newEmail: email })
  })

  return
}

export interface DisableTwoFactorRequestProps {
  userId: string
  input: z.infer<typeof identityInput>
}

/** Wyłączenie 2FA: hasło (jeśli jest) i aktualny kod albo kod zapasowy. */
export async function disableTwoFactorRequest(
  props: DisableTwoFactorRequestProps,
) {
  const { userId, input } = props

  const user = await database.transaction(async (transaction) => {
    const account = await currentUser({ userId })
    if (!account.totpEnabledAt) {
      return account
    }

    await confirmIdentity({ transaction, user: account, input })
    await disableTwoFactor({ transaction, userId })

    return account
  })

  await notify({ user, kind: EmailKind.TwoFactorOff })

  return
}

export interface NewRecoveryCodesRequestProps {
  userId: string
  input: z.infer<typeof identityInput>
  codes: string[]
}

/** Nowe kody zapasowe (stare przestają działać); wymaga kodu 2FA. */
export async function newRecoveryCodesRequest(
  props: NewRecoveryCodesRequestProps,
) {
  const { userId, input, codes } = props

  await database.transaction(async (transaction) => {
    const user = await currentUser({ userId })
    if (!user.totpEnabledAt) {
      throw new ApiError(
        ErrorReason.AuthInvalidCode,
        ErrorCode.Validation,
        'code',
      )
    }

    await confirmIdentity({ transaction, user, input })
    await transaction
      .update(users)
      .set({ recoveryCodes: codes.map(hashRecoveryCode) })
      .where(eq(users.id, userId))
  })

  return { recoveryCodes: codes }
}

export interface EnableTwoFactorRequestProps {
  userId: string
  input: z.infer<typeof totpEnableInput>
  currentSession: string | null
  codes: string[]
}

/** Włączenie 2FA: kod z aplikacji dla tego sekretu (+ hasło); zwraca kody zapasowe raz. */
export async function enableTwoFactorRequest(
  props: EnableTwoFactorRequestProps,
) {
  const { userId, input, currentSession, codes } = props

  const user = await database.transaction(async (transaction) => {
    const account = await currentUser({ userId })

    assertNotDemo({ user: account })
    const isWrongPassword =
      account.passwordHash &&
      !(await verifyPassword({
        password: input.password ?? '',
        stored: account.passwordHash,
      }))
    if (isWrongPassword) {
      throw new ApiError(
        ErrorReason.AuthWrongPassword,
        ErrorCode.Validation,
        'password',
      )
    }

    const step = verifyTotp({
      secret: input.secret,
      code: input.code,
      lastStep: null,
    })
    const isInvalidCode = step === null
    if (isInvalidCode) {
      throw new ApiError(
        ErrorReason.AuthInvalidCode,
        ErrorCode.Validation,
        'code',
      )
    }

    await transaction
      .update(users)
      .set({
        totpSecret: encryptSecret({ secret: input.secret }),
        totpEnabledAt: new Date(),
        totpLastStep: step,
        recoveryCodes: codes.map(hashRecoveryCode),
      })
      .where(eq(users.id, userId))
    // Pozostałe urządzenia logują się od nowa, już z drugim krokiem.
    await revokeOtherSessions({
      transaction,
      userId,
      keepFamily: currentSession,
    })

    return account
  })

  await notify({ user, kind: EmailKind.TwoFactorOn })

  return { recoveryCodes: codes }
}

export interface RevokeOtherSessionsRequestProps {
  userId: string
  currentSession: string | null
}

/** Wylogowanie wszystkich urządzeń poza tym. */
export async function revokeOtherSessionsRequest(
  props: RevokeOtherSessionsRequestProps,
) {
  const { userId, currentSession } = props

  await database.transaction((transaction) =>
    revokeOtherSessions({ transaction, userId, keepFamily: currentSession }),
  )

  return
}

export interface ChangePasswordRequestProps {
  userId: string
  input: z.infer<typeof passwordChangeInput>
  currentSession: string | null
}

export async function changePasswordRequest(props: ChangePasswordRequestProps) {
  const { userId, input, currentSession } = props

  const user = await currentUser({ userId })

  assertNotDemo({ user })
  // Konto założone przez Google nie ma hasła: pierwsze hasło ustawia się bez obecnego.
  const isWrongPassword =
    user.passwordHash &&
    !(await verifyPassword({
      password: input.currentPassword,
      stored: user.passwordHash,
    }))
  if (isWrongPassword) {
    throw new ApiError(
      ErrorReason.AuthWrongPassword,
      ErrorCode.Validation,
      'currentPassword',
    )
  }

  const passwordHash = await hashPassword({ password: input.newPassword })

  await database.transaction(async (transaction) => {
    await transaction
      .update(users)
      .set({ passwordHash, passwordChangedAt: new Date() })
      .where(eq(users.id, userId))
    await revokeOtherSessions({
      transaction,
      userId,
      keepFamily: currentSession,
    })
  })
  await notify({ user, kind: EmailKind.PasswordChanged })

  return
}

export interface DeleteAccountRequestProps {
  userId: string
  input: z.infer<typeof deleteAccountInput>
}

export async function deleteAccountRequest(props: DeleteAccountRequestProps) {
  const { userId, input } = props

  const user = await currentUser({ userId })

  await database.transaction((transaction) =>
    consumeDeletionCode({ transaction, userId, code: input.code }),
  )
  // Najpierw koniec płatności, potem ON DELETE CASCADE usuwa wszystkie dane konta.
  const isBillingEnabled = billingEnabled()
  if (isBillingEnabled) {
    await cancelSubscriptionsFor({ userId })
  }

  await database.delete(users).where(eq(users.id, userId))
  await notify({ user, kind: EmailKind.AccountDeleted })
  cutAccess({ userId })

  return
}
