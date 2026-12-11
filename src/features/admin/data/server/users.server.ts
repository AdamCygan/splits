import { eq } from 'drizzle-orm'

import { z } from 'zod'

import {
  cutAccess,
  restoreAccess,
} from '#/features/auth/data/server/access.server'

import { billingEnabled } from '#/features/billing/data/server/stripe.server'

import { database } from '#/server/db/client'

import { users } from '#/server/db/schema'

import { cancelSubscriptionsFor } from '#/features/billing/data/server/cancel.server'
import { stripeCustomerUrl } from '#/features/billing/data/server/repository.server'

import {
  securityStatus,
  sessionsOf,
} from '#/features/account/data/server/notifications.server'

import { PAGE_SIZE, revokeAllSessions } from './accounts.server'
import { log } from './audit-log.server'

import type { UserRow, findUser } from './accounts.server'

import { describeOne, findUsers, userFilterInput } from './users-query.server'
import { isValidRoles, rolesLabel } from '#/shared/domain/roles'
import { PlanCode } from '#/features/auth/data/dto'
import { AdminActionKind } from '#/features/admin/domain/admin'

export const listInput = userFilterInput.extend({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
})

export const patchInput = z
  .object({
    plan: z.enum(PlanCode),
    roles: z
      .number()
      .int()
      .refine((roles) => isValidRoles({ roles })),
    disabled: z.boolean(),
  })
  .partial()
  .refine((patch) => Object.keys(patch).length > 0)

/** Usunięcie konta tylko po przepisaniu jego adresu e-mail (ochrona przed pomyłką). */
export const deleteInput = z.object({
  confirmEmail: z.string().trim().max(320),
})

export interface DescribeFilterProps {
  filter: Record<string, unknown>
}

/** Krótki opis filtrów eksportu do dziennika (bez wartości pustych). */
export const describeFilter = (props: DescribeFilterProps) => {
  const { filter } = props

  return Object.entries(filter)
    .filter(([key, value]) => {
      const hasValueAndIsNotDir = value !== undefined && key !== 'dir'

      return hasValueAndIsNotDir
    })
    .map(([key, value]) => `${key}=${String(value)}`)
    .join(', ')
}

export interface ListUsersProps {
  page: number
  filter: Omit<z.infer<typeof listInput>, 'page'>
}

export async function listUsers(props: ListUsersProps) {
  const { page, filter } = props

  const result = await findUsers({
    filter,
    page: { size: PAGE_SIZE, number: page },
  })

  return { ...result, page, pageSize: PAGE_SIZE }
}

export interface ExportUsersProps {
  admin: UserRow
  filter: z.infer<typeof userFilterInput>
}

/** Wszystkie konta z filtrami (do CSV w przeglądarce); eksport trafia do dziennika. */
export async function exportUsers(props: ExportUsersProps) {
  const { admin, filter } = props

  const result = await findUsers({ filter, page: null })

  await database.transaction((transaction) =>
    log({
      transaction,
      admin,
      target: null,
      action: AdminActionKind.UsersExported,
      detail: `${result.items.length}; ${describeFilter({ filter })}`,
    }),
  )

  return result.items
}

export interface GetUserDetailProps {
  user: Awaited<ReturnType<typeof findUser>>
}

/** Szczegóły konta: dane, bezpieczeństwo, zalogowane urządzenia i płatności. */
export async function getUserDetail(props: GetUserDetailProps) {
  const { user } = props

  const [row, security, sessions] = await Promise.all([
    describeOne({ user }),
    securityStatus({ user }),
    sessionsOf({ userId: user.id, currentFamily: null }),
  ])

  return {
    ...row,
    security,
    sessions,
    billing: {
      enabled: billingEnabled(),
      stripeCustomerId: user.stripeCustomerId,
      stripeUrl: stripeCustomerUrl({ customerId: user.stripeCustomerId }),
    },
  }
}

export interface ChangeUserProps {
  admin: UserRow
  user: Awaited<ReturnType<typeof findUser>>
  input: z.infer<typeof patchInput>
}

/** Zmiana planu, roli albo blokada. Każda zmiana osobno w dzienniku. */
export async function changeUser(props: ChangeUserProps) {
  const { admin, user, input } = props

  const updated = await database.transaction(async (transaction) => {
    const set: Partial<UserRow> = {}
    const changesPlan = input.plan !== undefined && input.plan !== user.plan
    if (changesPlan) {
      set.plan = input.plan
      await log({
        transaction,
        admin,
        target: user,
        action: AdminActionKind.PlanChanged,
        detail: `${user.plan} → ${input.plan}`,
      })
    }

    const changesRole = input.roles !== undefined && input.roles !== user.roles
    if (changesRole) {
      set.roles = input.roles
      await log({
        transaction,
        admin,
        target: user,
        action: AdminActionKind.RoleChanged,
        detail: `${rolesLabel({ roles: user.roles })} → ${rolesLabel({ roles: input.roles! })}`,
      })
    }

    const changesDisabled =
      input.disabled !== undefined && input.disabled !== !!user.disabledAt
    if (changesDisabled) {
      set.disabledAt = input.disabled ? new Date() : null

      if (input.disabled) {
        await revokeAllSessions({ transaction, userId: user.id })
      }

      const action = input.disabled
        ? AdminActionKind.UserBlocked
        : AdminActionKind.UserUnblocked

      await log({
        transaction,
        admin,
        target: user,
        action,
      })
    }

    const hasNoChanges = Object.keys(set).length === 0
    if (hasNoChanges) {
      return user
    }

    const [row] = await transaction
      .update(users)
      .set(set)
      .where(eq(users.id, user.id))
      .returning()

    return row!
  })
  const isDisabling = input.disabled === true
  if (isDisabling) {
    cutAccess({ userId: user.id })
  }

  const isEnabling = input.disabled === false
  if (isEnabling) {
    restoreAccess({ userId: user.id })
  }

  return await describeOne({ user: updated })
}

export interface RevokeUserSessionsProps {
  admin: UserRow
  user: Awaited<ReturnType<typeof findUser>>
}

/** Wylogowanie ze wszystkich urządzeń (np. po zgłoszeniu przejęcia konta). */
export async function revokeUserSessions(props: RevokeUserSessionsProps) {
  const { admin, user } = props

  await database.transaction(async (transaction) => {
    await revokeAllSessions({ transaction, userId: user.id })
    await log({
      transaction,
      admin,
      target: user,
      action: AdminActionKind.SessionsRevoked,
    })
  })

  return
}

export interface DeleteUserProps {
  admin: UserRow
  user: Awaited<ReturnType<typeof findUser>>
}

/**
 * Usunięcie konta z danymi: najpierw koniec subskrypcji w Stripe, potem ON DELETE CASCADE.
 * Wymaga przepisania adresu konta.
 */
export async function deleteUser(props: DeleteUserProps) {
  const { admin, user } = props

  const isBillingEnabled = billingEnabled()
  if (isBillingEnabled) {
    await cancelSubscriptionsFor({ userId: user.id })
  }

  await database.transaction(async (transaction) => {
    await log({
      transaction,
      admin,
      target: user,
      action: AdminActionKind.UserDeleted,
      detail: `plan ${user.plan}`,
    })
    await transaction.delete(users).where(eq(users.id, user.id))
  })
  cutAccess({ userId: user.id })

  return
}
