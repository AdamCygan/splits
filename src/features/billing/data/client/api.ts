import { billingSchema, invoiceSchema } from '../dto'
import type { BillingStatus, Invoice } from '../dto'
import { planSchema, PlanCode } from '#/features/auth/data/dto'
import type { BillingInterval } from '#/features/billing/domain/plans'
import { z } from '#/lib/zod'
import { get, send } from '#/shared/data/http'
import type { R } from '#/shared/data/http'
import { HttpMethod } from '#/lib/api-client'
import type {
  RedirectUrl,
  CheckoutConfirmation,
} from '#/features/billing/data/dto'

export interface BillingApi {
  status: () => R<BillingStatus>
  /** Adres Stripe Checkout dla Pro (miesięcznie albo rocznie). */
  checkout: (interval: BillingInterval) => R<RedirectUrl>
  /** Po powrocie z płatności: plan od razu, bez czekania na webhook. */
  sync: (sessionId: string) => R<CheckoutConfirmation>
  /** Adres Stripe Customer Portal (faktury, karta, anulowanie). */
  portal: () => R<RedirectUrl>
  invoices: () => R<Array<Invoice>>
}

/** Wywołania API (/api/v1) tej funkcji; kształt odpowiedzi sprawdzają schematy z dto.ts. */
export const billingApi: BillingApi = {
  status: () => get({ path: '/billing', schema: billingSchema }),
  checkout: (interval) =>
    send({
      method: HttpMethod.POST,
      path: '/billing/checkout',
      schema: z.object({ url: z.url() }),
      body: {
        plan: PlanCode.Pro,
        interval,
      },
    }),
  sync: (sessionId) =>
    send({
      method: HttpMethod.POST,
      path: '/billing/sync',
      schema: z.object({ plan: planSchema, paid: z.boolean() }),
      body: { sessionId },
    }),
  portal: () =>
    send({
      method: HttpMethod.POST,
      path: '/billing/portal',
      schema: z.object({ url: z.url() }),
    }),
  invoices: () =>
    get({ path: '/billing/invoices', schema: z.array(invoiceSchema) }),
}
