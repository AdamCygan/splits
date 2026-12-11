import Stripe from 'stripe'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { eq, sql } from 'drizzle-orm'
import {
  planForPrice,
  setStripeClient,
} from '../../src/features/billing/data/server/stripe.server'
import { database } from '#/server/db/client'
import { payments, users } from '#/server/db/schema'
import { client, lastDeleteCode, registered } from './helpers'
import { PlanCode } from '../../src/features/auth/data/dto'
import { BillingInterval } from '../../src/features/billing/domain/plans'
import type {
  IdBody,
  IdEmailBody,
  EmailBody,
  PlanBody,
  CodeBody,
  WorkDateBody,
} from './bodies'
import type { RedirectUrl } from '../../src/features/billing/data/dto'
import { ErrorReason } from '../../src/shared/domain/error-reason'
import {
  InvoiceStatus,
  SubscriptionStatus,
} from '../../src/features/billing/domain/stripe-statuses'

interface CustomerState {
  id: string
  email: string
  metadata: Record<string, string>
}

interface CheckoutSessionBody {
  client_reference_id: string
  subscription: string | null
  payment_status: string
}

interface WebhookBody {
  received?: boolean
  duplicate?: boolean
  code?: string
}

interface SyncedBody {
  plan: string
  paid: boolean
}

/**
 * Płatności na prawdziwym API i bazie, z fałszywym klientem Stripe (bez sieci).
 * Webhooki są podpisywane prawdziwym algorytmem Stripe, więc weryfikacja podpisu jest testowana naprawdę.
 */
const SECRET = 'whsec_test_secret'
const real = new Stripe('sk_test_fake')

interface PriceRecurring {
  interval: string
}

interface ItemPrice {
  id: string
  lookup_key: string | null
  recurring?: PriceRecurring
}

interface SubscriptionItem {
  price: ItemPrice
  quantity: number
  current_period_end: number
}

interface SubscriptionItems {
  data: Array<SubscriptionItem>
}

interface Sub {
  id: string
  customer: string
  status: SubscriptionStatus
  metadata: Record<string, string>
  cancel_at_period_end: boolean
  cancel_at: number | null
  items: SubscriptionItems
}

const state = {
  customers: [] as Array<CustomerState>,
  sessions: new Map<string, CheckoutSessionBody>(),
  subscriptions: new Map<string, Sub>(),
  checkoutParams: [] as Array<Record<string, unknown>>,
  canceled: [] as Array<string>,
}

/** Wycinki parametrów Stripe, których używa atrapa klienta. */
interface PriceListParams {
  lookup_keys: Array<string>
}

interface CustomerParams {
  email: string
  metadata: Record<string, string>
}

interface PortalParams {
  customer: string
}

interface InvoiceListParams {
  customer: string
}

interface StripeInvoiceProps {
  customer: string
}

/** Faktura roczna Pro w formacie Stripe (kwota w centach, data w sekundach). */
const stripeInvoice = (props: StripeInvoiceProps) => {
  const { customer } = props

  const nextId = `in_${customer}`
  const created = Date.UTC(2026, 10, 20) / 1000
  const invoice_pdf = `https://pay.stripe.com/invoice/${customer}/pdf`
  const hosted_invoice_url = `https://invoice.stripe.com/i/${customer}`

  return {
    id: nextId,
    number: 'PH-0001',
    created,
    total: 4900,
    currency: 'usd',
    status: InvoiceStatus.Paid,
    invoice_pdf,
    hosted_invoice_url,
  }
}

/** Ceny Pro w Stripe: nowe (miesięczna i roczna) i stara roczna sprzed zmiany cennika. */
const PRICES = {
  month: {
    id: 'price_pro_monthly',
    lookup_key: 'timeblame_pro_monthly',
    recurring: { interval: BillingInterval.Month },
  },
  year: {
    id: 'price_pro_yearly',
    lookup_key: 'timeblame_pro_yearly',
    recurring: { interval: BillingInterval.Year },
  },
  legacy: { id: 'price_legacy_yearly', lookup_key: 'splits_pro_yearly' },
}

let count = 0
const nextYear = Math.floor(Date.now() / 1000) + 365 * 86_400

const fake = {
  webhooks: real.webhooks,
  invoices: {
    list: async (props: InvoiceListParams) => {
      const { customer } = props

      return {
        data: [stripeInvoice({ customer })],
      }
    },
  },
  prices: {
    list: async (props: PriceListParams) => {
      const { lookup_keys } = props

      const data = Object.values(PRICES).filter(
        (price) => price.lookup_key && lookup_keys.includes(price.lookup_key),
      )

      return {
        data,
      }
    },
  },
  customers: {
    create: async (params: CustomerParams) => {
      const customer = { id: `cus_${++count}`, ...params }

      state.customers.push(customer)

      return customer
    },
    retrieve: async (id: string) => {
      const customer = state.customers.find((saved) => saved.id === id)
      if (customer) {
        return customer
      }

      // Jak Stripe dla klienta z innego trybu (test/live) albo usuniętego.
      throw Object.assign(new Error(`No such customer: '${id}'`), {
        code: 'resource_missing',
      })
    },
  },
  checkout: {
    sessions: {
      create: async (params: Record<string, unknown>) => {
        state.checkoutParams.push(params)
        const id = `cs_test_${++count}`

        state.sessions.set(id, {
          client_reference_id: params.client_reference_id as string,
          subscription: null,
          payment_status: 'unpaid',
        })

        const url = `https://checkout.stripe.com/c/pay/${id}`

        return { id, url }
      },
      retrieve: async (id: string) => {
        const session = state.sessions.get(id)
        if (!session) {
          throw new Error('No such session')
        }

        return { id, ...session }
      },
    },
  },
  subscriptions: {
    retrieve: async (id: string) => {
      const subscription = state.subscriptions.get(id)
      if (!subscription) {
        throw new Error('No such subscription')
      }

      return subscription
    },
    cancel: async (id: string) => {
      state.canceled.push(id)
      const subscription = state.subscriptions.get(id)
      if (!subscription) {
        return { id, status: SubscriptionStatus.Canceled }
      }

      const ended = { ...subscription, status: SubscriptionStatus.Canceled }

      state.subscriptions.set(id, ended)

      return ended
    },
  },
  billingPortal: {
    sessions: {
      create: async (props: PortalParams) => {
        const { customer } = props

        const urlValue = `https://billing.stripe.com/p/session/${customer}`

        return {
          url: urlValue,
        }
      },
    },
  },
}

setStripeClient({ fake: fake as unknown as Stripe })
afterAll(() => setStripeClient({ fake: null }))

interface StripeEventData {
  object: unknown
}

interface StripeEvent {
  id: string
  type: string
  data: StripeEventData
}

interface WebhookProps {
  event: StripeEvent
  secret?: string
}

/** Wysyła zdarzenie do webhooka z poprawnym (albo złym) podpisem Stripe-Signature. */
async function webhook(props: WebhookProps) {
  const { event, secret = SECRET } = props

  const payload = JSON.stringify({
    object: 'event',
    api_version: '2026-10-28.endive',
    ...event,
  })
  const signature = await real.webhooks.generateTestHeaderStringAsync({
    payload,
    secret,
  })

  return client().post<WebhookBody>('/stripe/webhook', undefined, {
    'Stripe-Signature': signature,
    'Content-Type': 'application/json',
    __raw: payload,
  })
}

interface MakeSubProps {
  userId: string
  customer: string
  patch?: Partial<Sub>
}

function makeSub(props: MakeSubProps): Sub {
  const { userId, customer, patch = {} } = props

  const idValue = `sub_${++count}`

  return {
    id: idValue,
    customer,
    status: SubscriptionStatus.Active,
    metadata: { userId, plan: PlanCode.Pro },
    cancel_at_period_end: false,
    cancel_at: null,
    items: {
      data: [
        {
          price: PRICES.year,
          quantity: 1,
          current_period_end: nextYear,
        },
      ],
    },
    ...patch,
  }
}

interface BillingSubscriptionBody {
  status: SubscriptionStatus
  interval: BillingInterval | null
  active: boolean
  currentPeriodEnd: string | null
  cancelAtPeriodEnd: boolean
}

interface Billing {
  enabled: boolean
  plan: string
  subscription: null | BillingSubscriptionBody
}

interface BuyProProps {
  price?: Sub['items']['data'][number]['price']
}

/** Konto po zakupie Pro: koszyk → Checkout → webhook checkout.session.completed. */
async function buyPro(props: BuyProProps = {}) {
  const { price = PRICES.year } = props

  const { apiClient } = await registered()
  const me = await apiClient.get<IdBody>('/account')
  const checkout = await apiClient.post<RedirectUrl>('/billing/checkout', {
    plan: PlanCode.Pro,
  })
  const sessionId = /cs_test_\d+/.exec(checkout.body.url)![0]
  const customer = state.customers.at(-1)!.id
  const subscription = makeSub({
    userId: me.body.id,
    customer,
    patch: {
      items: {
        data: [{ price, quantity: 1, current_period_end: nextYear }],
      },
    },
  })

  state.subscriptions.set(subscription.id, subscription)
  state.sessions.set(sessionId, {
    client_reference_id: me.body.id,
    subscription: subscription.id,
    payment_status: 'paid',
  })
  const response = await webhook({
    event: {
      id: `evt_${++count}`,
      type: 'checkout.session.completed',
      data: {
        object: {
          id: sessionId,
          object: 'checkout.session',
          mode: 'subscription',
          client_reference_id: me.body.id,
          subscription: subscription.id,
          customer,
        },
      },
    },
  })

  expect(response.status).toBe(200)

  return {
    apiClient,
    userId: me.body.id,
    sub: subscription,
    sessionId,
    customer,
  }
}

beforeEach(() => {
  state.checkoutParams.length = 0
})

interface ChargeProps {
  refunded: boolean
}

interface ChargeParams {
  type: string
  refunded: number
}

interface EntryProps {
  workDate: string
}

describe('billing (Stripe, Pro monthly or yearly)', () => {
  it('Should open a yearly Pro checkout for a free account', async () => {
    const { apiClient } = await registered()
    const me = await apiClient.get<IdEmailBody>('/account')
    const status = await apiClient.get<Billing>('/billing')

    expect(status.body).toEqual({
      enabled: true,
      plan: PlanCode.Free,
      subscription: null,
    })

    const response = await apiClient.post<RedirectUrl>('/billing/checkout', {
      plan: PlanCode.Pro,
    })

    expect(response.status).toBe(200)
    expect(response.body.url).toMatch(/^https:\/\/checkout\.stripe\.com\//)
    const params = state.checkoutParams[0]!

    expect(params).toMatchObject({
      mode: 'subscription',
      client_reference_id: me.body.id,
      line_items: [{ price: 'price_pro_yearly', quantity: 1 }],
      billing_address_collection: 'required',
      tax_id_collection: { enabled: true },
      subscription_data: {
        metadata: { userId: me.body.id, plan: PlanCode.Pro },
      },
    })
    expect(params.success_url).toContain(
      '/app/settings/plan?checkout=success&session_id={CHECKOUT_SESSION_ID}',
    )
    expect(params.cancel_url).toContain(
      '/app/checkout?interval=year&canceled=1',
    )

    // Drugie podejście używa tego samego klienta Stripe.
    const customers = state.customers.length

    await apiClient.post('/billing/checkout', { plan: PlanCode.Pro })
    expect(state.customers.length).toBe(customers)
    expect(state.checkoutParams[1]!.customer).toBe(params.customer)
    expect(state.customers.at(-1)!.email).toBe(me.body.email)
  })

  it('Should replace a customer saved in test mode when the server switches to live keys', async () => {
    const { apiClient } = await registered()
    const me = await apiClient.get<IdBody>('/account')

    await database
      .update(users)
      .set({ stripeCustomerId: 'cus_from_test_mode' })
      .where(eq(users.id, me.body.id))

    const response = await apiClient.post<RedirectUrl>('/billing/checkout', {
      plan: PlanCode.Pro,
    })

    expect(response.status).toBe(200)
    const customer = state.customers.at(-1)!

    expect(customer.email).toBe(
      (await apiClient.get<EmailBody>('/account')).body.email,
    )
    expect(state.checkoutParams.at(-1)!.customer).toBe(customer.id)
    const [row] = await database
      .select({ stripeCustomerId: users.stripeCustomerId })
      .from(users)
      .where(eq(users.id, me.body.id))

    expect(row!.stripeCustomerId).toBe(customer.id)
  })

  it('Should open a monthly Pro checkout with the monthly price', async () => {
    const { apiClient } = await registered()
    const before = state.checkoutParams.length
    const response = await apiClient.post<RedirectUrl>('/billing/checkout', {
      plan: PlanCode.Pro,
      interval: BillingInterval.Month,
    })

    expect(response.status).toBe(200)
    const params = state.checkoutParams[before]!

    expect(params).toMatchObject({
      line_items: [{ price: 'price_pro_monthly', quantity: 1 }],
      metadata: expect.objectContaining({ interval: BillingInterval.Month }),
    })
    expect(params.cancel_url).toContain(
      '/app/checkout?interval=month&canceled=1',
    )
  })

  it.each<[string, Record<string, unknown>]>([
    ['lifetime', { plan: PlanCode.Lifetime }],
    ['team', { plan: 'team' }],
    ['weekly Pro', { plan: PlanCode.Pro, interval: 'week' }],
  ])('Should reject %s at checkout', async (_unused, body) => {
    const { apiClient } = await registered()

    expect((await apiClient.post('/billing/checkout', body)).status).toBe(400)
  })

  it('Should turn Pro on from a signed webhook and process each event once', async () => {
    const { apiClient, sub: subscription } = await buyPro()

    expect((await apiClient.get<PlanBody>('/account')).body.plan).toBe(
      PlanCode.Pro,
    )
    const status = await apiClient.get<Billing>('/billing')

    expect(status.body.subscription).toMatchObject({
      status: SubscriptionStatus.Active,
      interval: BillingInterval.Year,
      active: true,
      cancelAtPeriodEnd: false,
    })
    expect(
      new Date(status.body.subscription!.currentPeriodEnd!).getTime(),
    ).toBe(nextYear * 1000)
    expect(
      (
        await apiClient.post<CodeBody>('/billing/checkout', {
          plan: PlanCode.Pro,
        })
      ).body.code,
    ).toBe(ErrorReason.BillingAlreadySubscribed)

    const event = {
      id: `evt_${++count}`,
      type: 'customer.subscription.updated',
      data: { object: { id: subscription.id, object: 'subscription' } },
    }

    state.subscriptions.set(subscription.id, {
      ...subscription,
      cancel_at_period_end: true,
    })
    expect((await webhook({ event })).body).toEqual({ received: true })
    expect((await webhook({ event })).body).toEqual({
      received: true,
      duplicate: true,
    })
    expect(
      (await apiClient.get<Billing>('/billing')).body.subscription
        ?.cancelAtPeriodEnd,
    ).toBe(true)
  })

  it.each<[string, Sub['items']['data'][number]['price'], BillingInterval]>([
    ['the monthly price', PRICES.month, BillingInterval.Month],
    [
      'the old yearly price from before the new pricing',
      PRICES.legacy,
      BillingInterval.Year,
    ],
  ])('Should turn Pro on for %s', async (_unused, price, interval) => {
    const { apiClient } = await buyPro({ price })

    expect((await apiClient.get<PlanBody>('/account')).body.plan).toBe(
      PlanCode.Pro,
    )
    expect(
      (await apiClient.get<Billing>('/billing')).body.subscription?.interval,
    ).toBe(interval)
  })

  it('Should reject webhooks with a wrong signature', async () => {
    const response = await webhook({
      event: {
        id: `evt_${++count}`,
        type: 'checkout.session.completed',
        data: { object: {} },
      },
      secret: 'whsec_someone_else',
    })

    expect(response.status).toBe(400)
    const unsigned = await client().post('/stripe/webhook', { id: 'evt_x' })

    expect(unsigned.status).toBe(400)
  })

  it('Should go back to Free when the subscription ends', async () => {
    const { apiClient, sub: subscription } = await buyPro()

    state.subscriptions.set(subscription.id, {
      ...subscription,
      status: SubscriptionStatus.Canceled,
    })
    await webhook({
      event: {
        id: `evt_${++count}`,
        type: 'customer.subscription.deleted',
        data: { object: { id: subscription.id, object: 'subscription' } },
      },
    })
    expect((await apiClient.get<PlanBody>('/account')).body.plan).toBe(
      PlanCode.Free,
    )
    expect(
      (await apiClient.get<Billing>('/billing')).body.subscription?.active,
    ).toBe(false)
  })

  it('Should keep Pro during a payment retry (past_due)', async () => {
    const { apiClient, sub: subscription } = await buyPro()

    state.subscriptions.set(subscription.id, {
      ...subscription,
      status: SubscriptionStatus.PastDue,
    })
    await webhook({
      event: {
        id: `evt_${++count}`,
        type: 'customer.subscription.updated',
        data: { object: { id: subscription.id, object: 'subscription' } },
      },
    })
    expect((await apiClient.get<PlanBody>('/account')).body.plan).toBe(
      PlanCode.Pro,
    )
    expect(
      (await apiClient.get<Billing>('/billing')).body.subscription?.status,
    ).toBe(SubscriptionStatus.PastDue)
  })

  it('Should sync right after returning from checkout, only for the owner', async () => {
    const { apiClient } = await registered()
    const me = await apiClient.get<IdBody>('/account')
    const checkout = await apiClient.post<RedirectUrl>('/billing/checkout', {
      plan: PlanCode.Pro,
    })
    const sessionId = /cs_test_\d+/.exec(checkout.body.url)![0]
    const subscription = makeSub({
      userId: me.body.id,
      customer: state.customers.at(-1)!.id,
    })

    state.subscriptions.set(subscription.id, subscription)
    state.sessions.set(sessionId, {
      client_reference_id: me.body.id,
      subscription: subscription.id,
      payment_status: 'paid',
    })

    const other = (await registered()).apiClient

    expect((await other.post('/billing/sync', { sessionId })).status).toBe(404)
    const synced = await apiClient.post<SyncedBody>('/billing/sync', {
      sessionId,
    })

    expect(synced.body).toEqual({ plan: PlanCode.Pro, paid: true })
  })

  it('Should open the customer portal and cancel billing when the account is deleted', async () => {
    const { apiClient, sub: subscription, customer } = await buyPro()
    const me = await apiClient.get<EmailBody>('/account')
    const portal = await apiClient.post<RedirectUrl>('/billing/portal')

    expect(portal.body.url).toBe(
      `https://billing.stripe.com/p/session/${customer}`,
    )
    await apiClient.post('/account/delete-code')
    await apiClient.del('/account', {
      code: lastDeleteCode({ to: me.body.email }),
    })
    expect(state.canceled).toContain(subscription.id)
  })

  it('Should end Pro and the subscription after a full refund, not a partial one', async () => {
    const { apiClient, sub: subscription, customer } = await buyPro()

    const charge = (props: ChargeProps) => {
      const { refunded } = props

      const amountRefunded = refunded ? 2400 : 500

      const idResult = `evt_${++count}`

      return {
        id: idResult,
        type: 'charge.refunded',
        data: {
          object: {
            id: `ch_${count}`,
            object: 'charge',
            customer,
            refunded,
            amount: 2400,
            amount_refunded: amountRefunded,
          },
        },
      }
    }

    expect((await webhook({ event: charge({ refunded: false }) })).status).toBe(
      200,
    )
    expect(state.canceled).not.toContain(subscription.id)
    expect((await apiClient.get<PlanBody>('/account')).body.plan).toBe(
      PlanCode.Pro,
    )

    expect((await webhook({ event: charge({ refunded: true }) })).status).toBe(
      200,
    )
    expect(state.canceled).toContain(subscription.id)
    expect((await apiClient.get<PlanBody>('/account')).body.plan).toBe(
      PlanCode.Free,
    )
    expect(
      (await apiClient.get<Billing>('/billing')).body.subscription,
    ).toMatchObject({
      status: SubscriptionStatus.Canceled,
      active: false,
    })
  })

  it('Should record each payment and its refunds for the revenue numbers', async () => {
    const { apiClient, customer } = await buyPro()
    const me = await apiClient.get<IdBody>('/account')
    const chargeId = `ch_revenue_${++count}`

    const charge = (props: ChargeParams) => {
      const { type, refunded } = props

      const nextId = `evt_${++count}`

      return {
        id: nextId,
        type,
        data: {
          object: {
            id: chargeId,
            object: 'charge',
            customer,
            status: 'succeeded',
            refunded: false,
            amount: 4900,
            amount_refunded: refunded,
            currency: 'usd',
            created: Date.UTC(2026, 10, 20) / 1000,
          },
        },
      }
    }

    await webhook({ event: charge({ type: 'charge.succeeded', refunded: 0 }) })
    await webhook({
      event: charge({ type: 'charge.refunded', refunded: 1000 }),
    })
    const [row] = await database
      .select()
      .from(payments)
      .where(eq(payments.id, chargeId))

    expect(row).toMatchObject({
      userId: me.body.id,
      stripeCustomerId: customer,
      amount: 4900,
      amountRefunded: 1000,
      currency: 'usd',
      paidAt: new Date(Date.UTC(2026, 10, 20)),
    })
  })

  it('Should limit Free reports to the last 30 days on the server', async () => {
    const { apiClient, email } = await registered()
    const types = await apiClient.get<Array<IdBody>>('/task-types')
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Warsaw',
    }).format(new Date())
    const old = new Date(Date.now() - 60 * 86_400_000)
      .toISOString()
      .slice(0, 10)

    const entry = (props: EntryProps) => {
      const { workDate } = props

      const title = `Task ${workDate}`

      return {
        taskTypeId: types.body[0]!.id,
        projectId: null,
        title,
        link: null,
        storyPoints: 1,
        workDate,
        startTime: null,
        endTime: null,
        durationMinutes: 30,
        note: null,
        running: false,
      }
    }

    // Starszego wpisu Free nie doda (limit 30 dni), ale może go mieć z czasów Pro.
    expect(
      (await apiClient.post('/time-entries', entry({ workDate: old }))).status,
    ).toBe(403)
    await database
      .update(users)
      .set({ plan: PlanCode.Pro })
      .where(sql`lower(${users.email}) = ${email}`)
    await apiClient.post('/time-entries', entry({ workDate: old }))
    await database
      .update(users)
      .set({ plan: PlanCode.Free })
      .where(sql`lower(${users.email}) = ${email}`)
    await apiClient.post('/time-entries', entry({ workDate: today }))
    const range = await apiClient.get<Array<WorkDateBody>>(
      `/time-entries?from=2000-01-01&to=${today}`,
    )

    expect(range.body.map((listedEntry) => listedEntry.workDate)).toEqual([
      today,
    ])
  })
})

describe('planForPrice', () => {
  it('Should keep Pro for an older price that lost its lookup key', () => {
    expect(
      planForPrice({
        price: {
          id: 'price_old',
          lookup_key: null,
          metadata: { plan: PlanCode.Pro },
        },
      }),
    ).toBe(PlanCode.Pro)
    expect(
      planForPrice({ price: { id: 'price_other', lookup_key: null } }),
    ).toBeNull()
  })

  it('Should list the Stripe invoices of the customer with links to the files', async () => {
    const { apiClient, customer } = await buyPro()
    const invoices =
      await apiClient.get<Array<Record<string, unknown>>>('/billing/invoices')

    expect(invoices.body).toEqual([
      {
        id: `in_${customer}`,
        number: 'PH-0001',
        date: '2026-11-20T00:00:00.000Z',
        total: 4900,
        currency: 'usd',
        status: InvoiceStatus.Paid,
        pdfUrl: `https://pay.stripe.com/invoice/${customer}/pdf`,
        url: `https://invoice.stripe.com/i/${customer}`,
      },
    ])
  })

  it('Should return no invoices for an account that never paid', async () => {
    const { apiClient } = await registered()

    expect((await apiClient.get('/billing/invoices')).body).toEqual([])
  })
})
