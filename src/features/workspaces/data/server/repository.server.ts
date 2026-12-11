import { and, asc, eq, ne, sql } from 'drizzle-orm'
import { currentUser } from '#/features/account/data/server/repository.server'
import { seedWorkspaceData } from '#/features/auth/data/server/workspace.server'
import { FREE_LIMITS, hasProAccess } from '#/features/billing/domain/plans'
import { copyNeeds } from '#/features/workspaces/domain/workspaces'
import type {
  ApplyTarget,
  CopyKind,
} from '#/features/workspaces/domain/workspaces'
import { database } from '#/server/db/client'
import type { Tx } from '#/server/db/client'
import { lowerName } from '#/server/db/helpers'
import * as schema from '#/server/db/schema'
import type { Scope } from '#/server/db/scope'
import { ApiError, conflict, notFound } from '#/server/http/errors'
import type { z } from 'zod'
import { copyInto } from './copy.server'
import type {
  Workspace,
  WorkspaceCreateInput,
  WorkspaceInput,
  WorkspaceState,
} from '../dto'
import type { prefsInput } from './inputs.server'
import { ErrorCode } from '#/shared/domain/error-code'
import { Locale } from '#/i18n/config'
import { ApplyPreference } from '#/shared/domain/apply'
import { ErrorReason } from '#/shared/domain/error-reason'

const toWorkspace = (
  row: typeof schema.workspaces.$inferSelect,
): Workspace => ({
  id: row.id,
  name: row.name,
  color: row.color,
})

export interface WorkspacesOfProps {
  transaction: Tx
  userId: string
}

/** Przestrzenie konta w kolejności z ustawień. */
export const workspacesOf = (props: WorkspacesOfProps) => {
  const { transaction, userId } = props

  return transaction
    .select()
    .from(schema.workspaces)
    .where(eq(schema.workspaces.userId, userId))
    .orderBy(asc(schema.workspaces.sortOrder), asc(schema.workspaces.createdAt))
}

export interface ResolveWorkspaceProps {
  userId: string
  requested: string | undefined
}

/**
 * Bieżąca przestrzeń żądania: ta z ciasteczka, jeśli należy do konta, inaczej pierwsza.
 * Konto bez przestrzeni (nie powinno się zdarzyć) dostaje nową, żeby aplikacja działała.
 */
export async function resolveWorkspace(props: ResolveWorkspaceProps) {
  const { userId, requested } = props

  const rows = await database
    .select({ id: schema.workspaces.id })
    .from(schema.workspaces)
    .where(eq(schema.workspaces.userId, userId))
    .orderBy(asc(schema.workspaces.sortOrder), asc(schema.workspaces.createdAt))
  const isRequestedOwn = requested && rows.some((row) => row.id === requested)
  if (isRequestedOwn) {
    return requested
  }

  const [firstRow] = rows
  if (firstRow) {
    return firstRow.id
  }

  // Konto usunięte przed chwilą (token jeszcze ważny): sesja już nie istnieje.
  const [user] = await database
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(eq(schema.users.id, userId))
  if (!user) {
    throw new ApiError(ErrorReason.AuthNoSession, ErrorCode.Unauthorized)
  }

  return database.transaction(async (transaction) => {
    const { locale, timezone } = await accountLocale({ transaction, userId })
    const [row] = await transaction
      .insert(schema.workspaces)
      .values({ userId, name: 'Workspace', color: '#3D3BF3' })
      .returning()

    await seedWorkspaceData({
      transaction,
      scope: { userId, workspaceId: row!.id },
      locale,
      timezone,
    })

    return row!.id
  })
}

interface AccountLocaleProps {
  transaction: Tx
  userId: string
}

async function accountLocale(props: AccountLocaleProps) {
  const { transaction, userId } = props

  const [userSetting] = await transaction
    .select({
      locale: schema.userSettings.locale,
      timezone: schema.userSettings.timezone,
    })
    .from(schema.userSettings)
    .where(eq(schema.userSettings.userId, userId))

  const isPl = userSetting?.locale === Locale.Pl

  const locale = isPl ? Locale.Pl : Locale.En
  const timezone = userSetting?.timezone ?? 'UTC'

  return {
    locale,
    timezone,
  }
}

export interface GetWorkspaceStateProps {
  scope: Scope
}

export async function getWorkspaceState(
  props: GetWorkspaceStateProps,
): Promise<WorkspaceState> {
  const { scope } = props

  const [rows, [prefs]] = await Promise.all([
    workspacesOf({ transaction: database, userId: scope.userId }),
    database
      .select({
        apply: schema.userSettings.workspaceApply,
        askDaily: schema.userSettings.askWorkspaceDaily,
      })
      .from(schema.userSettings)
      .where(eq(schema.userSettings.userId, scope.userId)),
  ])

  const items = rows.map(toWorkspace)

  return {
    current: scope.workspaceId,
    items,
    prefs: { apply: prefs?.apply ?? {}, askDaily: prefs?.askDaily ?? true },
  }
}

interface OwnWorkspaceProps {
  transaction: Tx
  userId: string
  id: string
}

/** Przestrzeń konta albo 404 (cudza wygląda tak samo jak nieistniejąca). */
async function ownWorkspace(props: OwnWorkspaceProps) {
  const { transaction, userId, id } = props

  const [row] = await transaction
    .select()
    .from(schema.workspaces)
    .where(
      and(eq(schema.workspaces.id, id), eq(schema.workspaces.userId, userId)),
    )
  if (!row) {
    throw notFound()
  }

  return row
}

interface AssertNameFreeProps {
  transaction: Tx
  userId: string
  name: string
  exceptId?: string
}

async function assertNameFree(props: AssertNameFreeProps) {
  const { transaction, userId, name, exceptId } = props

  const exceptIdFilter = exceptId
    ? ne(schema.workspaces.id, exceptId)
    : undefined

  const [taken] = await transaction
    .select({ id: schema.workspaces.id })
    .from(schema.workspaces)
    .where(
      and(
        eq(schema.workspaces.userId, userId),
        sql`lower(${schema.workspaces.name}) = ${lowerName({ value: name })}`,
        exceptIdFilter,
      ),
    )
  if (taken) {
    throw conflict({ reason: ErrorReason.NameTaken, field: 'name' })
  }
}

export interface CreateWorkspaceProps {
  userId: string
  input: WorkspaceCreateInput
}

/**
 * Nowa przestrzeń: konfiguracja startowa w języku konta, potem wybrane rzeczy skopiowane
 * z innej przestrzeni (rodzaje pracy, statusy, skala SP…). Plan Free ma jedną przestrzeń.
 */
export async function createWorkspace(props: CreateWorkspaceProps) {
  const { userId, input } = props

  const row = await database.transaction(async (transaction) => {
    const user = await currentUser({ userId })
    const existing = await workspacesOf({ transaction, userId })
    const isOverFreeLimit =
      !hasProAccess({ user }) && existing.length >= FREE_LIMITS.workspaces
    if (isOverFreeLimit) {
      throw new ApiError(ErrorReason.PlanLimitWorkspaces, ErrorCode.Forbidden)
    }

    await assertNameFree({ transaction, userId, name: input.name })
    const source = input.copyFrom
      ? await ownWorkspace({ transaction, userId, id: input.copyFrom })
      : null
    const [created] = await transaction
      .insert(schema.workspaces)
      .values({
        userId,
        name: input.name.trim(),
        color: input.color,
        sortOrder: existing.length,
      })
      .returning()
    const { locale, timezone } = await accountLocale({ transaction, userId })
    const to = { userId, workspaceId: created!.id }

    await seedWorkspaceData({ transaction, scope: to, locale, timezone })
    const copiesSetup = source && input.copy.length
    if (copiesSetup) {
      await copyInto({
        transaction,
        from: { userId, workspaceId: source.id },
        to,
        kinds: copyNeeds({ kinds: input.copy }),
      })
    }

    return created!
  })

  return toWorkspace(row)
}

export interface UpdateWorkspaceProps {
  userId: string
  id: string
  input: WorkspaceInput
}

export async function updateWorkspace(props: UpdateWorkspaceProps) {
  const { userId, id, input } = props

  const row = await database.transaction(async (transaction) => {
    await ownWorkspace({ transaction, userId, id })
    await assertNameFree({
      transaction,
      userId,
      name: input.name,
      exceptId: id,
    })
    const [updated] = await transaction
      .update(schema.workspaces)
      .set({ name: input.name.trim(), color: input.color })
      .where(eq(schema.workspaces.id, id))
      .returning()

    return updated!
  })

  return toWorkspace(row)
}

export interface ReorderWorkspacesProps {
  userId: string
  ids: ReadonlyArray<string>
}

/** Nowa kolejność (skróty Alt+Shift+1…9 idą po niej). */
export async function reorderWorkspaces(props: ReorderWorkspacesProps) {
  const { userId, ids } = props

  await database.transaction(async (transaction) => {
    for (const [key, id] of ids.entries()) {
      await transaction
        .update(schema.workspaces)
        .set({ sortOrder: key })
        .where(
          and(
            eq(schema.workspaces.id, id),
            eq(schema.workspaces.userId, userId),
          ),
        )
    }
  })

  return (await workspacesOf({ transaction: database, userId })).map(
    toWorkspace,
  )
}

export interface DeleteWorkspaceProps {
  userId: string
  id: string
}

/**
 * Usuwa przestrzeń z całą zawartością (projekty, sprinty, wpisy…). Ostatniej nie da się usunąć.
 * Działający timer albo przerwa w tej przestrzeni znikają razem z nią.
 */
export async function deleteWorkspace(props: DeleteWorkspaceProps) {
  const { userId, id } = props

  await database.transaction(async (transaction) => {
    await ownWorkspace({ transaction, userId, id })
    const all = await workspacesOf({ transaction, userId })
    const isLastWorkspace = all.length <= 1
    if (isLastWorkspace) {
      throw new ApiError(ErrorReason.WorkspaceLast, ErrorCode.Conflict)
    }

    await transaction
      .delete(schema.workspaces)
      .where(eq(schema.workspaces.id, id))
  })
}

export interface CopyToWorkspaceProps {
  userId: string
  id: string
  from: string
  kinds: ReadonlyArray<CopyKind>
}

/** Kopiuje wybrane rzeczy z innej przestrzeni konta do `id` (łączy z tym, co już jest). */
export async function copyToWorkspace(props: CopyToWorkspaceProps) {
  const { userId, id, from, kinds } = props

  const isMovedWorkspace = id === from
  if (isMovedWorkspace) {
    throw new ApiError(
      ErrorReason.ValidationInvalid,
      ErrorCode.Validation,
      'from',
    )
  }

  await database.transaction(async (transaction) => {
    await ownWorkspace({ transaction, userId, id })
    await ownWorkspace({ transaction, userId, id: from })
    await copyInto({
      transaction,
      from: { userId, workspaceId: from },
      to: { userId, workspaceId: id },
      kinds: copyNeeds({ kinds }),
    })
  })
}

export interface AssertOwnWorkspaceProps {
  userId: string
  id: string
}

/** Ustawia bieżącą przestrzeń (sprawdza tylko, czy należy do konta; ciasteczko ustawia trasa). */
export async function assertOwnWorkspace(props: AssertOwnWorkspaceProps) {
  const { userId, id } = props

  return toWorkspace(await ownWorkspace({ transaction: database, userId, id }))
}

export interface UpdatePrefsProps {
  userId: string
  input: z.infer<typeof prefsInput>
}

export async function updatePrefs(props: UpdatePrefsProps) {
  const { userId, input } = props

  const noApply = input.apply === undefined

  const optionalWorkspaceApply = noApply
    ? {}
    : {
        workspaceApply: sql`${schema.userSettings.workspaceApply} || ${JSON.stringify(input.apply)}::jsonb`,
      }
  const noAskDaily = input.askDaily === undefined

  const optionalAskWorkspaceDaily = noAskDaily
    ? {}
    : { askWorkspaceDaily: input.askDaily }

  await database
    .update(schema.userSettings)
    .set({
      ...optionalWorkspaceApply,
      ...optionalAskWorkspaceDaily,
    })
    .where(eq(schema.userSettings.userId, userId))
}

export interface ApplyTargetsProps {
  transaction: Tx
  scope: Scope
  applyTo: ApplyTarget | undefined
}

/**
 * Przestrzenie, do których trafia zmiana: bieżąca albo wszystkie przestrzenie konta
 * (bieżąca zawsze pierwsza, bo jej wynik wraca do klienta).
 */
export async function applyTargets(
  props: ApplyTargetsProps,
): Promise<Array<Scope>> {
  const { transaction, scope, applyTo } = props

  const isSingleWorkspace = applyTo !== ApplyPreference.All
  if (isSingleWorkspace) {
    return [scope]
  }

  const rows = await workspacesOf({ transaction, userId: scope.userId })

  return [
    scope,
    ...rows
      .filter((row) => row.id !== scope.workspaceId)
      .map((row) => ({ userId: scope.userId, workspaceId: row.id })),
  ]
}

export interface TargetIdsProps {
  scope: Scope
  applyTo: ApplyTarget | undefined
}

/** Id przestrzeni, do których trafia zmiana (bieżąca pierwsza). */
export const targetIds = async (props: TargetIdsProps) => {
  const { scope, applyTo } = props

  return (await applyTargets({ transaction: database, scope, applyTo })).map(
    (scopedRow) => scopedRow.workspaceId,
  )
}
