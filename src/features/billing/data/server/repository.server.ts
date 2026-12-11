import { and, desc, eq, inArray, isNull } from 'drizzle-orm'

import type Stripe from 'stripe'

import { z } from 'zod'

import { database } from '#/server/db/client'

import type { Tx } from '#/server/db/client'

import {
  payments,
  stripeEvents,
  subscriptions,
  userSettings,
  users,
} from '#/server/db/schema'

import { serverEnv } from '#/server/env'

import {
  billingEnabled,
  intervalOfPrice,
  planForPrice,
  priceFor,
  stripe,
} from './stripe.server'

import { ApiError } from '#/server/http/errors'

import {
  assertNotDemo,
  currentUser,
} from '#/features/account/data/server/repository.server'
import { ErrorCode } from '#/shared/domain/error-code'
import { isAdmin } from '#/shared/domain/roles'
import { Locale } from '#/i18n/config'
import { BillingInterval } from '#/features/billing/domain/plans'
import { PlanCode } from '#/features/auth/data/dto'
import { ErrorReason } from '#/shared/domain/error-reason'
import {
  ACTIVE_SUBSCRIPTION_STATUSES,
  InvoiceStatus,
  SubscriptionStatus,
  isActiveSubscription,
  isInvoiceStatus,
  isSubscriptionStatus,
} from '#/features/billing/domain/stripe-statuses'

export interface StripeStatusProps {
  status: string | null
}

/** Status subskrypcji ze Stripe → nasz enum; nieznany (nowy w API Stripe) nie daje planu. */
const subscriptionStatusOf = (props: StripeStatusProps) => {
  const { status } = props

  const isKnown = status !== null && isSubscriptionStatus(status)

  const knownStatus = isKnown ? status : SubscriptionStatus.Incomplete

  return knownStatus
}

/** Status faktury ze Stripe → nasz enum; faktura bez statusu to szkic. */
const invoiceStatusOf = (props: StripeStatusProps) => {
  const { status } = props

  const isKnown = status !== null && isInvoiceStatus(status)

  const knownStatus = isKnown ? status : InvoiceStatus.Draft

  return knownStatus
}

export interface SyncSubscriptionProps {
  transaction: Tx
  subscription: Stripe.Subscription
  knownUserId?: string | null
}

/** Kopia subskrypcji ze Stripe w bazie + przeliczenie planu użytkownika. */
export async function syncSubscription(props: SyncSubscriptionProps) {
  const { transaction, subscription, knownUserId } = props

  const subscriptionCustomer = subscription.customer
  const isCustomerString = typeof subscriptionCustomer === 'string'

  const customerId = isCustomerString
    ? subscriptionCustomer
    : subscriptionCustomer.id
  let userId = knownUserId ?? subscription.metadata.userId ?? null
  if (!userId) {
    const [owner] = await transaction
      .select({ id: users.id })
      .from(users)
      .where(eq(users.stripeCustomerId, customerId))

    userId = owner?.id ?? null
  }

  if (!userId) {
    return null
  }

  const [owner] = await transaction
    .select({ id: users.id })
    .from(users)
    .where(eq(users.id, userId))
  if (!owner) {
    return null
  }

  const item = subscription.items.data[0]
  const plan = item ? planForPrice({ price: item.price }) : null
  const isUnknownItem = !item || !plan
  if (isUnknownItem) {
    return null
  }

  const currentPeriodEnd = item.current_period_end
    ? new Date(item.current_period_end * 1000)
    : null

  const isCanceling =
    subscription.cancel_at_period_end || subscription.cancel_at !== null

  const values = {
    userId,
    stripeCustomerId: customerId,
    status: subscriptionStatusOf({ status: subscription.status }),
    plan,
    priceId: item.price.id,
    interval: intervalOfPrice({ price: item.price }),
    quantity: item.quantity ?? 1,
    currentPeriodEnd,
    cancelAtPeriodEnd: isCanceling,
  }

  await transaction
    .insert(subscriptions)
    .values({ id: subscription.id, ...values })
    .onConflictDoUpdate({ target: subscriptions.id, set: values })
  await transaction
    .update(users)
    .set({ stripeCustomerId: customerId })
    .where(and(eq(users.id, userId), isNull(users.stripeCustomerId)))
  await recomputePlan({ transaction, userId })

  return userId
}

export interface RecomputePlanProps {
  transaction: Tx
  userId: string
}

/** Plan = najlepsza aktywna subskrypcja; Lifetime (dawne zakupy) zostaje na zawsze. */
export async function recomputePlan(props: RecomputePlanProps) {
  const { transaction, userId } = props

  const [user] = await transaction
    .select({ plan: users.plan })
    .from(users)
    .where(eq(users.id, userId))
  const isLifetimeOrMissing = !user || user.plan === PlanCode.Lifetime
  if (isLifetimeOrMissing) {
    return
  }

  const active = await transaction
    .select({ plan: subscriptions.plan })
    .from(subscriptions)
    .where(
      and(
        eq(subscriptions.userId, userId),
        inArray(subscriptions.status, ACTIVE_SUBSCRIPTION_STATUSES),
      ),
    )
  const hasAnyActive = active.some(
    (subscription) => subscription.plan === PlanCode.Pro,
  )

  const plan = hasAnyActive ? PlanCode.Pro : PlanCode.Free
  const isPlanChange = plan !== user.plan
  if (isPlanChange) {
    await transaction.update(users).set({ plan }).where(eq(users.id, userId))
  }
}

export interface LatestSubscriptionProps {
  userId: string
}

export async function latestSubscription(props: LatestSubscriptionProps) {
  const { userId } = props

  const [row] = await database
    .select()
    .from(subscriptions)
    .where(eq(subscriptions.userId, userId))
    .orderBy(desc(subscriptions.updatedAt))
    .limit(1)

  return row ?? null
}

export interface CustomerForProps {
  user: typeof users.$inferSelect
}

/** Klient Stripe dla konta: tworzony raz, z e-mailem i id użytkownika w metadanych. */
export async function customerFor(props: CustomerForProps) {
  const { user } = props

  const savedCustomer = user.stripeCustomerId
    ? await existingCustomer({ customerId: user.stripeCustomerId })
    : null
  if (savedCustomer) {
    return savedCustomer
  }

  const customer = await stripe()
    .customers.create({
      email: user.email,
      name: user.displayName,
      metadata: { userId: user.id },
    })
    .catch(() => {
      throw new ApiError(ErrorReason.BillingFailed, ErrorCode.UpstreamFailed)
    })

  await database
    .update(users)
    .set({ stripeCustomerId: customer.id })
    .where(eq(users.id, user.id))

  return customer.id
}

interface ExistingCustomerProps {
  customerId: string
}

/**
 * Zapisany klient, o ile istnieje w bieżącym trybie Stripe. Tryb testowy i live mają
 * osobnych klientów: po przejściu na klucze live klient z testów zostaje zastąpiony nowym.
 */
async function existingCustomer(props: ExistingCustomerProps) {
  const { customerId } = props

  const customer = await stripe()
    .customers.retrieve(customerId)
    .catch((error: unknown) => {
      const isMissing =
        typeof error === 'object' &&
        error !== null &&
        Reflect.get(error, 'code') === 'resource_missing'
      if (isMissing) {
        return null
      }

      throw new ApiError(ErrorReason.BillingFailed, ErrorCode.UpstreamFailed)
    })
  const isUsable = customer !== null && !customer.deleted

  const usableCustomerId = isUsable ? customer.id : null

  return usableCustomerId
}

export const checkoutInput = z.object({
  plan: z.literal(PlanCode.Pro),
  /** Co miesiąc albo raz w roku; te same funkcje, inna płatność. Starsze klienty: rok. */
  interval: z.enum(BillingInterval).default(BillingInterval.Year),
})

export const syncInput = z.object({ sessionId: z.string().regex(/^cs_[\w]+$/) })

export interface ListInvoicesProps {
  customerId: string | null
}

/** Faktury klienta Stripe (ostatnie 24); bez płatności albo bez klienta pusta lista. */
export async function listInvoices(props: ListInvoicesProps) {
  const { customerId } = props

  const cannotListInvoices = !billingEnabled() || !customerId
  if (cannotListInvoices) {
    return []
  }

  const list = await stripe()
    .invoices.list({ customer: customerId, limit: 24 })
    .catch((error: unknown) => {
      console.error('[billing] invoices', error)
      throw new ApiError(ErrorReason.BillingFailed, ErrorCode.UpstreamFailed)
    })

  return list.data.map((invoice) => {
    const status = invoiceStatusOf({ status: invoice.status })
    const number = invoice.number ?? null
    const date = new Date(invoice.created * 1000).toISOString()
    const pdfUrl = invoice.invoice_pdf ?? null
    const url = invoice.hosted_invoice_url ?? null

    return {
      id: invoice.id,
      number,
      date,
      total: invoice.total,
      currency: invoice.currency,
      status,
      pdfUrl,
      url,
    }
  })
}

export interface StripeCustomerUrlProps {
  customerId: string | null
}

/** Karta klienta w panelu Stripe (tryb testowy dla kluczy sk_test/rk_test). */
export function stripeCustomerUrl(props: StripeCustomerUrlProps) {
  const { customerId } = props

  const key = serverEnv.stripe?.secretKey
  const isNotConfigured = !key || !customerId
  if (isNotConfigured) {
    return null
  }

  const test = /^(sk|rk)_test_/.test(key)

  const modeSegment = test ? 'test/' : ''

  return `https://dashboard.stripe.com/${modeSegment}customers/${customerId}`
}

export interface RecordChargeProps {
  charge: Stripe.Charge
}

/**
 * Wpłata do statystyk przychodu: zapłacona kwota i zwroty z obciążenia Stripe. To samo
 * obciążenie przychodzi przy zapłacie i przy każdym zwrocie, więc zapis jest idempotentny.
 */
export async function recordCharge(props: RecordChargeProps) {
  const { charge } = props

  const isNotSucceeded = charge.status !== 'succeeded'
  if (isNotSucceeded) {
    return
  }

  const chargeCustomer = charge.customer
  const isCustomerString = typeof chargeCustomer === 'string'

  const customerId = isCustomerString
    ? chargeCustomer
    : (chargeCustomer?.id ?? null)
  const [owner] = customerId
    ? await database
        .select({ id: users.id })
        .from(users)
        .where(eq(users.stripeCustomerId, customerId))
    : []
  const values = {
    userId: owner?.id ?? null,
    stripeCustomerId: customerId,
    amount: charge.amount,
    amountRefunded: charge.amount_refunded,
    currency: charge.currency,
    paidAt: new Date(charge.created * 1000),
  }

  await database
    .insert(payments)
    .values({ id: charge.id, ...values })
    .onConflictDoUpdate({
      target: payments.id,
      set: { amountRefunded: values.amountRefunded, updatedAt: new Date() },
    })
}

/** Zdarzenia Stripe, które obsługujemy (pozostałe pomijamy). */
export enum StripeEventType {
  CheckoutCompleted = 'checkout.session.completed',
  ChargeSucceeded = 'charge.succeeded',
  ChargeRefunded = 'charge.refunded',
  SubscriptionCreated = 'customer.subscription.created',
  SubscriptionUpdated = 'customer.subscription.updated',
  SubscriptionDeleted = 'customer.subscription.deleted',
  SubscriptionPaused = 'customer.subscription.paused',
  SubscriptionResumed = 'customer.subscription.resumed',
}

const stripeEventTypes = new Set<string>(Object.values(StripeEventType))

const isStripeEventType = (type: string): type is StripeEventType =>
  stripeEventTypes.has(type)

export interface EndAfterRefundProps {
  charge: Stripe.Charge
}

/**
 * Pełny zwrot (np. w ramach 14 dni) kończy subskrypcję od razu: bez tego klient po zwrocie
 * nadal miałby Pro, a za rok Stripe obciążyłby go ponownie. Częściowy zwrot (rabat, gest
 * dobrej woli) niczego nie zmienia.
 */
export async function endAfterRefund(props: EndAfterRefundProps) {
  const { charge } = props

  const { customer } = charge
  const isNotRefunded = !charge.refunded || !customer
  if (isNotRefunded) {
    return
  }

  const isCustomerString = typeof customer === 'string'

  const customerId = isCustomerString ? customer : customer.id
  const rows = await database
    .select({ id: subscriptions.id })
    .from(subscriptions)
    .where(
      and(
        eq(subscriptions.stripeCustomerId, customerId),
        inArray(subscriptions.status, ACTIVE_SUBSCRIPTION_STATUSES),
      ),
    )

  for (const { id } of rows) {
    const current = await stripe().subscriptions.retrieve(id)
    const isCanceled =
      subscriptionStatusOf({ status: current.status }) ===
      SubscriptionStatus.Canceled

    const ended = isCanceled
      ? current
      : await stripe().subscriptions.cancel(id, {
          cancellation_details: { comment: `Refund ${charge.id}` },
        })

    await database.transaction((transaction) =>
      syncSubscription({ transaction, subscription: ended }),
    )
  }
}

export interface GetBillingStatusProps {
  user: Awaited<ReturnType<typeof currentUser>>
}

/** Stan planu i subskrypcji do strony „Plan” i koszyka. */
export async function getBillingStatus(props: GetBillingStatusProps) {
  const { user } = props

  const subscription = await latestSubscription({ userId: user.id })

  const enabled = billingEnabled()
  const subscriptionValue = subscription
    ? {
        status: subscription.status,
        plan: subscription.plan,
        interval: subscription.interval,
        active: isActiveSubscription({ status: subscription.status }),
        currentPeriodEnd: subscription.currentPeriodEnd?.toISOString() ?? null,
        cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
      }
    : null

  return {
    enabled,
    plan: user.plan,
    subscription: subscriptionValue,
  }
}

export interface GetInvoicesProps {
  user: Awaited<ReturnType<typeof currentUser>>
}

/** Faktury i paragony ze Stripe (ostatnie 24), z linkami do PDF i strony płatności. */
export async function getInvoices(props: GetInvoicesProps) {
  const { user } = props

  return await listInvoices({ customerId: user.stripeCustomerId })
}

export interface OpenCheckoutProps {
  user: Awaited<ReturnType<typeof currentUser>>
  plan: z.infer<typeof checkoutInput>['plan']
  interval: z.infer<typeof checkoutInput>['interval']
}

/** Koszyk → Stripe Checkout: subskrypcja Pro płatna z góry za miesiąc albo za rok. */
export async function openCheckout(props: OpenCheckoutProps) {
  const { user, plan, interval } = props

  assertNotDemo({ user })
  const isBillingDisabled = !billingEnabled()
  if (isBillingDisabled) {
    throw new ApiError(ErrorReason.BillingUnavailable, ErrorCode.Unavailable)
  }

  // Administrator ma Pro bez opłat, a Lifetime na zawsze: kupowanie nie ma sensu.
  const alreadyHasPlan =
    user.plan === PlanCode.Lifetime ||
    user.plan === plan ||
    isAdmin({ roles: user.roles })
  if (alreadyHasPlan) {
    throw new ApiError(ErrorReason.BillingAlreadySubscribed, ErrorCode.Conflict)
  }

  const subscription = await latestSubscription({ userId: user.id })
  const isAlreadySubscribed =
    subscription &&
    isActiveSubscription({ status: subscription.status }) &&
    subscription.plan === plan
  if (isAlreadySubscribed) {
    throw new ApiError(ErrorReason.BillingAlreadySubscribed, ErrorCode.Conflict)
  }

  const [settings] = await database
    .select({ locale: userSettings.locale })
    .from(userSettings)
    .where(eq(userSettings.userId, user.id))
  // Zmiana miesięczny ↔ roczny przy aktywnej subskrypcji idzie przez Customer Portal.
  const price = await priceFor({ interval })
  const customer = await customerFor({ user })
  const isPl = settings?.locale === Locale.Pl

  const locale = isPl ? Locale.Pl : Locale.En

  const session = await stripe()
    .checkout.sessions.create({
      mode: 'subscription',
      customer,
      client_reference_id: user.id,
      line_items: [{ price, quantity: 1 }],
      metadata: { userId: user.id, plan, interval },
      subscription_data: { metadata: { userId: user.id, plan, interval } },
      allow_promotion_codes: true,
      billing_address_collection: 'required',
      tax_id_collection: { enabled: true },
      customer_update: { address: 'auto', name: 'auto' },
      automatic_tax: { enabled: serverEnv.stripe?.automaticTax ?? false },
      locale,
      success_url: `${serverEnv.appUrl}/app/settings/plan?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${serverEnv.appUrl}/app/checkout?interval=${interval}&canceled=1`,
    })
    .catch((error: unknown) => {
      console.error('[billing] checkout', error)
      throw new ApiError(ErrorReason.BillingFailed, ErrorCode.UpstreamFailed)
    })
  if (!session.url) {
    throw new ApiError(ErrorReason.BillingFailed, ErrorCode.UpstreamFailed)
  }

  return { url: session.url }
}

export interface SyncCheckoutProps {
  userId: string
  sessionId: z.infer<typeof syncInput>['sessionId']
}

/**
 * Po powrocie z płatności: synchronizacja od razu (webhook bywa o kilka sekund wolniejszy).
 * Sesja musi należeć do zalogowanego użytkownika.
 */
export async function syncCheckout(props: SyncCheckoutProps) {
  const { userId, sessionId } = props

  const session = await stripe()
    .checkout.sessions.retrieve(sessionId)
    .catch(() => {
      throw new ApiError(ErrorReason.BillingFailed, ErrorCode.UpstreamFailed)
    })
  const isForeignSession = session.client_reference_id !== userId
  if (isForeignSession) {
    throw new ApiError(ErrorReason.NotFound, ErrorCode.NotFound)
  }

  const sessionSubscription = session.subscription
  const isSubscriptionString = typeof sessionSubscription === 'string'

  const subId = isSubscriptionString
    ? sessionSubscription
    : sessionSubscription?.id
  if (subId) {
    const subscription = await stripe().subscriptions.retrieve(subId)

    await database.transaction((transaction) =>
      syncSubscription({ transaction, subscription, knownUserId: userId }),
    )
  }

  const user = await currentUser({ userId })

  const paid = session.payment_status === 'paid'

  return { plan: user.plan, paid }
}

export interface OpenPortalProps {
  user: Awaited<ReturnType<typeof currentUser>>
}

/** Stripe Customer Portal: faktury, karta, anulowanie na koniec okresu. */
export async function openPortal(props: OpenPortalProps) {
  const { user } = props

  assertNotDemo({ user })

  if (!user.stripeCustomerId) {
    throw new ApiError(ErrorReason.NotFound, ErrorCode.NotFound)
  }

  const session = await stripe()
    .billingPortal.sessions.create({
      customer: user.stripeCustomerId,
      return_url: `${serverEnv.appUrl}/app/settings/plan`,
    })
    .catch(() => {
      throw new ApiError(ErrorReason.BillingFailed, ErrorCode.UpstreamFailed)
    })

  return { url: session.url }
}

export interface HandleStripeEventProps {
  event: Stripe.Event
}

/** Sesja Checkout zakończona: subskrypcja z niej trafia do bazy z właścicielem z koszyka. */
async function onCheckoutCompleted(props: HandleStripeEventProps) {
  const { event } = props

  const session = event.data.object as Stripe.Checkout.Session
  const sessionSubscription = session.subscription
  const isSubscriptionString = typeof sessionSubscription === 'string'

  const subId = isSubscriptionString
    ? sessionSubscription
    : sessionSubscription?.id
  const isSubscriptionCheckout = session.mode === 'subscription' && subId
  if (isSubscriptionCheckout) {
    const subscription = await stripe().subscriptions.retrieve(subId)

    await database.transaction((transaction) =>
      syncSubscription({
        transaction,
        subscription,
        knownUserId: session.client_reference_id,
      }),
    )
  }
}

async function onChargeSucceeded(props: HandleStripeEventProps) {
  const { event } = props

  await recordCharge({ charge: event.data.object as Stripe.Charge })
}

/** Zwrot: zapis płatności i koniec planu, gdy zwrot był pełny. */
async function onChargeRefunded(props: HandleStripeEventProps) {
  const { event } = props

  const charge = event.data.object as Stripe.Charge

  await recordCharge({ charge })
  await endAfterRefund({ charge })
}

/** Zmiana subskrypcji: stan zawsze świeży ze Stripe, więc kolejność zdarzeń nie ma znaczenia. */
async function onSubscriptionChanged(props: HandleStripeEventProps) {
  const { event } = props

  const { id } = event.data.object as Stripe.Subscription
  const subscription = await stripe().subscriptions.retrieve(id)

  await database.transaction((transaction) =>
    syncSubscription({ transaction, subscription }),
  )
}

/** Rejestr: rodzaj zdarzenia Stripe → jego obsługa. */
const stripeEventHandlers: Record<
  StripeEventType,
  (props: HandleStripeEventProps) => Promise<void>
> = {
  [StripeEventType.CheckoutCompleted]: onCheckoutCompleted,
  [StripeEventType.ChargeSucceeded]: onChargeSucceeded,
  [StripeEventType.ChargeRefunded]: onChargeRefunded,
  [StripeEventType.SubscriptionCreated]: onSubscriptionChanged,
  [StripeEventType.SubscriptionUpdated]: onSubscriptionChanged,
  [StripeEventType.SubscriptionDeleted]: onSubscriptionChanged,
  [StripeEventType.SubscriptionPaused]: onSubscriptionChanged,
  [StripeEventType.SubscriptionResumed]: onSubscriptionChanged,
}

/**
 * Zdarzenie Stripe (z poprawnym podpisem). Każde obsługujemy raz (tabela stripe_events),
 * a subskrypcję zawsze pobieramy świeżą ze Stripe, więc kolejność zdarzeń nie ma znaczenia.
 * false = zdarzenie już było obsłużone.
 */
export async function handleStripeEvent(props: HandleStripeEventProps) {
  const { event } = props

  const fresh = await database
    .insert(stripeEvents)
    .values({ id: event.id, type: event.type })
    .onConflictDoNothing()
    .returning({ id: stripeEvents.id })
  const isDuplicate = fresh.length === 0
  if (isDuplicate) {
    return false
  }

  try {
    const eventType = event.type
    const isHandledEvent = isStripeEventType(eventType)

    const handler = isHandledEvent ? stripeEventHandlers[eventType] : undefined

    await handler?.({ event })
  } catch (error) {
    // Zdarzenie nie zostało obsłużone: usuwamy znacznik, żeby ponowienie Stripe je przetworzyło.
    await database.delete(stripeEvents).where(eq(stripeEvents.id, event.id))
    throw error
  }

  return true
}
