import { and, count, countDistinct, eq, gte, inArray, sql } from 'drizzle-orm'

import {
  ACTIVE_SUBSCRIPTION_STATUSES,
  PAYING_SUBSCRIPTION_STATUSES,
  PAYMENT_PROBLEM_STATUSES,
} from '#/features/billing/domain/stripe-statuses'

import { database } from '#/server/db/client'

import { payments, subscriptions, timeEntries, users } from '#/server/db/schema'

import { DAY } from './accounts.server'
import { monthlyRecurring } from '../../domain/admin'
import { PlanCode } from '#/features/auth/data/dto'
import { BillingInterval } from '#/features/billing/domain/plans'

export interface SinceProps {
  days: number
}

export interface ActiveSinceProps {
  days: number
}

export async function getStats() {
  const since = (props: SinceProps) => {
    const { days } = props

    return new Date(Date.now() - days * DAY)
  }

  const real = eq(users.isDemo, false)

  const activeSince = (props: ActiveSinceProps) => {
    const { days } = props

    return database
      .select({ count: countDistinct(timeEntries.userId) })
      .from(timeEntries)
      .innerJoin(users, eq(users.id, timeEntries.userId))
      .where(and(real, gte(timeEntries.createdAt, since({ days }))))
  }

  const net = sql`${payments.amount} - ${payments.amountRefunded}`
  const [
    [totals],
    demo,
    [active7],
    [active30],
    [subscriptionStats],
    [problems],
    revenue,
    signups,
    [billing],
  ] = await Promise.all([
    database
      .select({
        users: count(),
        new7: sql<number>`count(*) filter (where ${users.createdAt} >= ${since({ days: 7 })})::int`,
        new30: sql<number>`count(*) filter (where ${users.createdAt} >= ${since({ days: 30 })})::int`,
        free: sql<number>`count(*) filter (where ${users.plan} = ${PlanCode.Free})::int`,
        pro: sql<number>`count(*) filter (where ${users.plan} = ${PlanCode.Pro})::int`,
        lifetime: sql<number>`count(*) filter (where ${users.plan} = ${PlanCode.Lifetime})::int`,
        blocked: sql<number>`count(*) filter (where ${users.disabledAt} is not null)::int`,
      })
      .from(users)
      .where(real),
    database.$count(users, eq(users.isDemo, true)),
    activeSince({ days: 7 }),
    activeSince({ days: 30 }),
    database
      .select({ active: count() })
      .from(subscriptions)
      .where(inArray(subscriptions.status, ACTIVE_SUBSCRIPTION_STATUSES)),
    database
      .select({ count: countDistinct(subscriptions.userId) })
      .from(subscriptions)
      .where(inArray(subscriptions.status, PAYMENT_PROBLEM_STATUSES)),
    database
      .select({
        currency: payments.currency,
        last30: sql<number>`coalesce(sum(${net}) filter (where ${payments.paidAt} >= ${since({ days: 30 })}), 0)::int`,
        last365: sql<number>`coalesce(sum(${net}) filter (where ${payments.paidAt} >= ${since({ days: 365 })}), 0)::int`,
        refunded365: sql<number>`coalesce(sum(${payments.amountRefunded}) filter (where ${payments.paidAt} >= ${since({ days: 365 })}), 0)::int`,
      })
      .from(payments)
      .groupBy(payments.currency)
      .orderBy(payments.currency),
    database
      .select({
        day: sql<string>`to_char(date_trunc('day', ${users.createdAt}), 'YYYY-MM-DD')`,
        count: count(),
      })
      .from(users)
      .where(and(real, gte(users.createdAt, since({ days: 13 }))))
      .groupBy(sql`1`)
      .orderBy(sql`1`),
    // Pro płacone teraz (aktywne i w okresie próbnym), z podziałem na okres i rezygnacje.
    database
      .select({
        monthly: sql<number>`count(*) filter (where ${subscriptions.interval} = ${BillingInterval.Month})::int`,
        yearly: sql<number>`count(*) filter (where ${subscriptions.interval} is distinct from ${BillingInterval.Month})::int`,
        cancelling: sql<number>`count(*) filter (where ${subscriptions.cancelAtPeriodEnd})::int`,
      })
      .from(subscriptions)
      .where(inArray(subscriptions.status, PAYING_SUBSCRIPTION_STATUSES)),
  ])

  const active7Value = active7?.count ?? 0
  const active30Value = active30?.count ?? 0
  const activeSubscriptions = subscriptionStats?.active ?? 0
  const paymentProblems = problems?.count ?? 0
  const mrr = monthlyRecurring({
    monthly: billing?.monthly ?? 0,
    yearly: billing?.yearly ?? 0,
  })

  return {
    ...totals!,
    demo,
    active7: active7Value,
    active30: active30Value,
    activeSubscriptions,
    paymentProblems,
    revenue,
    signups,
    subscriptions: {
      monthly: billing?.monthly ?? 0,
      yearly: billing?.yearly ?? 0,
      cancelling: billing?.cancelling ?? 0,
    },
    /** Miesięczny przychód z aktywnych subskrypcji Pro (centy USD, z VAT, bez rabatów). */
    mrr,
  }
}
