import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lt,
  max,
  or,
  sql,
} from 'drizzle-orm'
import type { SQL } from 'drizzle-orm'
import { z } from 'zod'
import { AdminUserSort } from '#/features/admin/domain/admin'
import { database } from '#/server/db/client'
import { subscriptions, timeEntries, users } from '#/server/db/schema'
import { isoDate } from '#/server/http/json'
import { isOwner } from '#/features/auth/data/server/repository.server'
import { DAY } from './accounts.server'
import type { UserRow } from './accounts.server'
import { PlanCode } from '#/features/auth/data/dto'
import {
  AccountStatusFilter,
  EmailFilter,
  PaymentFilter,
  TwoFactorFilter,
} from '#/features/admin/data/dto'
import { SortDir } from '#/shared/domain/sort'
import {
  PAYMENT_PROBLEM_STATUSES,
  isActiveSubscription,
} from '#/features/billing/domain/stripe-statuses'

/** Filtry i sortowanie listy kont (te same dla strony listy i eksportu CSV). */
export const userFilterInput = z.object({
  q: z.string().trim().max(100).optional(),
  plan: z.enum(PlanCode).optional(),
  status: z.enum(AccountStatusFilter).optional(),
  payment: z.enum(PaymentFilter).optional(),
  email: z.enum(EmailFilter).optional(),
  twoFactor: z.enum(TwoFactorFilter).optional(),
  inactiveDays: z.coerce.number().int().min(1).max(3650).optional(),
  sort: z.enum(AdminUserSort).default(AdminUserSort.Created),
  dir: z.enum(SortDir).default(SortDir.Desc),
})

export type UserFilter = z.infer<typeof userFilterInput>

interface EscapeLikeProps {
  value: string
}

const escapeLike = (props: EscapeLikeProps) => {
  const { value } = props

  return value.replace(/[\\%_]/g, '\\$&')
}

/** Liczniki wpisów na konto: ile, ostatni dzień pracy i ostatnie dodanie wpisu (aktywność). */
const entryStats = database
  .select({
    userId: timeEntries.userId,
    entries: count().as('entries'),
    lastEntryOn: max(timeEntries.workDate).as('last_entry_on'),
    lastActiveAt: max(timeEntries.createdAt).as('last_active_at'),
  })
  .from(timeEntries)
  .groupBy(timeEntries.userId)
  .as('entry_stats')

interface WhereOfProps {
  filter: UserFilter
}

function whereOf(props: WhereOfProps): SQL | undefined {
  const { filter } = props

  const pattern = filter.q ? `%${escapeLike({ value: filter.q })}%` : null
  const since = filter.inactiveDays
    ? new Date(Date.now() - filter.inactiveDays * DAY)
    : null

  const planFilter = filter.plan ? eq(users.plan, filter.plan) : undefined
  const isBlocked = filter.status === AccountStatusFilter.Blocked

  const blockedFilter = isBlocked ? isNotNull(users.disabledAt) : undefined
  const isActive = filter.status === AccountStatusFilter.Active

  const activeFilter = isActive ? isNull(users.disabledAt) : undefined
  const isUnverifiedEmail = filter.email === EmailFilter.Unverified

  const unverifiedEmailFilter = isUnverifiedEmail
    ? isNull(users.emailVerifiedAt)
    : undefined
  const isOnTwoFactor = filter.twoFactor === TwoFactorFilter.On

  const onTwoFactorFilter = isOnTwoFactor
    ? isNotNull(users.totpEnabledAt)
    : undefined
  const isOffTwoFactor = filter.twoFactor === TwoFactorFilter.Off

  const offTwoFactorFilter = isOffTwoFactor
    ? isNull(users.totpEnabledAt)
    : undefined
  const isProblemPayment = filter.payment === PaymentFilter.Problem

  const problemPaymentFilter = isProblemPayment
    ? inArray(
        users.id,
        database
          .select({ id: subscriptions.userId })
          .from(subscriptions)
          .where(inArray(subscriptions.status, PAYMENT_PROBLEM_STATUSES)),
      )
    : undefined
  const sinceFilter = since
    ? and(
        lt(users.createdAt, since),
        or(isNull(entryStats.lastActiveAt), lt(entryStats.lastActiveAt, since)),
      )
    : undefined
  const patternFilter = pattern
    ? or(
        ilike(users.email, pattern),
        ilike(users.username, pattern),
        ilike(users.displayName, pattern),
      )
    : undefined

  return and(
    // Konta demo tylko po wybraniu filtra „demo”, żeby nie zaśmiecały listy klientów.
    eq(users.isDemo, filter.status === AccountStatusFilter.Demo),
    planFilter,
    blockedFilter,
    activeFilter,
    unverifiedEmailFilter,
    onTwoFactorFilter,
    offTwoFactorFilter,
    problemPaymentFilter,
    // Nieaktywny = konto starsze niż okres i bez nowego wpisu w tym okresie.
    sinceFilter,
    patternFilter,
  )
}

function orderOf(props: UserFilter): Array<SQL> {
  const { sort, dir } = props

  const column = {
    created: sql`${users.createdAt}`,
    name: sql`lower(${users.displayName})`,
    email: sql`lower(${users.email})`,
    plan: sql`${users.plan}`,
    lastLogin: sql`${users.lastLoginAt}`,
    lastActive: sql`${entryStats.lastActiveAt}`,
    entries: sql`coalesce(${entryStats.entries}, 0)`,
  }[sort]

  // Puste wartości (nigdy) zawsze na końcu; remis rozstrzyga data założenia.
  const isAsc = dir === SortDir.Asc

  const ascItem = isAsc
    ? sql`${column} asc nulls last`
    : sql`${column} desc nulls last`
  const createdOrder = isAsc ? asc(users.createdAt) : desc(users.createdAt)

  return [ascItem, createdOrder]
}

export interface PageRequest {
  size: number
  number: number
}

export interface FindUsersProps {
  filter: UserFilter
  page: PageRequest | null
}

/** Strona listy kont (albo całość do eksportu, gdy `page` = null) z liczbą wszystkich trafień. */
export async function findUsers(props: FindUsersProps) {
  const { filter, page } = props

  const where = whereOf({ filter })
  const base = database
    .select({
      user: users,
      entries: entryStats.entries,
      lastEntryOn: entryStats.lastEntryOn,
      lastActiveAt: entryStats.lastActiveAt,
    })
    .from(users)
    .leftJoin(entryStats, eq(entryStats.userId, users.id))
    .where(where)
    .orderBy(...orderOf(filter))
  const pageItem = page
    ? base.limit(page.size).offset((page.number - 1) * page.size)
    : base.limit(10_000)

  const [[total], rows] = await Promise.all([
    database
      .select({ count: count() })
      .from(users)
      .leftJoin(entryStats, eq(entryStats.userId, users.id))
      .where(where),
    pageItem,
  ])

  const totalValue = total?.count ?? 0
  const items = await describe({
    rows: rows.map(({ user, ...stats }) => ({ user, stats })),
  })

  return {
    total: totalValue,
    items,
  }
}

interface UserActivityStats {
  entries: number | null
  lastEntryOn: string | null
  lastActiveAt: Date | string | null
}

interface StatsRow {
  user: UserRow
  stats: UserActivityStats | null
}

export interface DescribeProps {
  rows: ReadonlyArray<StatsRow>
}

/** Wiersze listy: konto + liczniki wpisów i najnowsza subskrypcja (jedno zapytanie na stronę). */
export async function describe(props: DescribeProps) {
  const { rows } = props

  const ids = rows.map((statsRow) => statsRow.user.id)
  const subscriptionRows = ids.length
    ? await database
        .select()
        .from(subscriptions)
        .where(inArray(subscriptions.userId, ids))
        .orderBy(desc(subscriptions.updatedAt))
    : []

  return rows.map(({ user, stats }) => {
    const subscription = subscriptionRows.find(
      (userSubscription) => userSubscription.userId === user.id,
    )

    const hasPassword = user.passwordHash !== null
    const emailVerified = user.emailVerifiedAt !== null
    const twoFactor = user.totpEnabledAt !== null
    const isOwnerValue = isOwner({ user })
    const disabledAt = isoDate({ date: user.disabledAt })
    const createdAt = user.createdAt.toISOString()
    const lastLoginAt = isoDate({ date: user.lastLoginAt })
    const lastActiveAt = stats?.lastActiveAt
      ? new Date(stats.lastActiveAt).toISOString()
      : null
    const entries = Number(stats?.entries ?? 0)
    const lastEntryOn = stats?.lastEntryOn ?? null
    const subscriptionValue = subscription
      ? {
          status: subscription.status,
          plan: subscription.plan,
          active: isActiveSubscription({ status: subscription.status }),
          currentPeriodEnd: isoDate({ date: subscription.currentPeriodEnd }),
          cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
        }
      : null

    return {
      id: user.id,
      username: user.username,
      email: user.email,
      displayName: user.displayName,
      roles: user.roles,
      plan: user.plan,
      isDemo: user.isDemo,
      hasPassword,
      emailVerified,
      twoFactor,
      isOwner: isOwnerValue,
      disabledAt,
      createdAt,
      lastLoginAt,
      lastActiveAt,
      entries,
      lastEntryOn,
      subscription: subscriptionValue,
    }
  })
}

export interface DescribeOneProps {
  user: UserRow
}

/** Jedno konto w tym samym kształcie co wiersz listy. */
export async function describeOne(props: DescribeOneProps) {
  const { user } = props

  const [stats] = await database
    .select({
      entries: count(),
      lastEntryOn: max(timeEntries.workDate),
      lastActiveAt: max(timeEntries.createdAt),
    })
    .from(timeEntries)
    .where(eq(timeEntries.userId, user.id))
  const [row] = await describe({ rows: [{ user, stats: stats ?? null }] })

  return row!
}
