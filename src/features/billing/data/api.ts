import { billingSchema, invoiceSchema } from './dto'
import type { BillingStatus, Invoice } from './dto'
import { planSchema } from '#/features/auth/data/dto'
import type { PlanCode } from '#/features/auth/data/dto'
import type { BillingInterval } from '#/features/billing/domain/plans'
import { z } from '#/lib/zod'
import { get, send } from '#/shared/data/http'
import type { R } from '#/shared/data/http'

export interface BillingApi {
  status: () => R<BillingStatus>
  /** Adres Stripe Checkout dla Pro (miesięcznie albo rocznie). */
  checkout: (interval: BillingInterval) => R<{ url: string }>
  /** Po powrocie z płatności: plan od razu, bez czekania na webhook. */
  sync: (sessionId: string) => R<{ plan: PlanCode; paid: boolean }>
  /** Adres Stripe Customer Portal (faktury, karta, anulowanie). */
  portal: () => R<{ url: string }>
  invoices: () => R<Array<Invoice>>
}

/** Wywołania API (/api/v1) tej funkcji; kształt odpowiedzi sprawdzają schematy z dto.ts. */
export const billingApi: BillingApi = {
  status: () => get({ path: '/billing', schema: billingSchema }),
  checkout: (interval) =>
    send({
      method: 'POST',
      path: '/billing/checkout',
      schema: z.object({ url: z.url() }),
      body: {
        plan: 'pro',
        interval,
      },
    }),
  sync: (sessionId) =>
    send({
      method: 'POST',
      path: '/billing/sync',
      schema: z.object({ plan: planSchema, paid: z.boolean() }),
      body: { sessionId },
    }),
  portal: () =>
    send({
      method: 'POST',
      path: '/billing/portal',
      schema: z.object({ url: z.url() }),
    }),
  invoices: () =>
    get({ path: '/billing/invoices', schema: z.array(invoiceSchema) }),
}
