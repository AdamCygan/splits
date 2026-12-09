import { eq } from 'drizzle-orm'

import { database } from '#/server/db/client'

import { subscriptions } from '#/server/db/schema'

import { stripe } from './stripe.server'

/** Przy usuwaniu konta: aktywne subskrypcje kończą się od razu (bez dalszych obciążeń). */
export async function cancelSubscriptionsFor(userId: string) {
  const rows = await database
    .select({ id: subscriptions.id, status: subscriptions.status })
    .from(subscriptions)
    .where(eq(subscriptions.userId, userId))

  for (const row of rows.filter(
    (subscription) => subscription.status !== 'canceled',
  )) {
    await stripe()
      .subscriptions.cancel(row.id)
      .catch((error: unknown) =>
        console.error('[billing] cancel', row.id, error),
      )
  }
}
