import { planSchema } from '#/features/auth/data/dto'
import type { PlanCode } from '#/features/auth/data/dto'
import { BillingInterval } from '#/features/billing/domain/plans'
import { z } from '#/lib/zod'
import {
  InvoiceStatus,
  SubscriptionStatus,
} from '#/features/billing/domain/stripe-statuses'

/** Kontrakt API (billing): typy DTO i schematy Zod sprawdzające odpowiedzi serwera. */

export interface Invoice {
  id: string
  number: string | null
  date: string
  /** W najmniejszej jednostce waluty (centy). */
  total: number
  currency: string
  status: InvoiceStatus
  pdfUrl: string | null
  url: string | null
}

export interface BillingSubscription {
  status: SubscriptionStatus
  plan: PlanCode
  /** Okres rozliczenia; null dla starych subskrypcji sprzed migracji. */
  interval: BillingInterval | null
  active: boolean
  /** Koniec opłaconego okresu (odnowienie albo koniec planu). */
  currentPeriodEnd: string | null
  cancelAtPeriodEnd: boolean
}

/** Stan płatności konta (GET /billing): Pro płatne co miesiąc albo co rok. */
export interface BillingStatus {
  /** false = serwer nie ma klucza Stripe; zakup jest wyłączony. */
  enabled: boolean
  plan: PlanCode
  subscription: BillingSubscription | null
}

export const billingSchema = z.object({
  enabled: z.boolean(),
  plan: planSchema,
  subscription: z
    .object({
      status: z.enum(SubscriptionStatus),
      plan: planSchema,
      interval: z.enum(BillingInterval).nullable().default(null),
      active: z.boolean(),
      currentPeriodEnd: z.string().nullable(),
      cancelAtPeriodEnd: z.boolean(),
    })
    .nullable(),
})

export const invoiceSchema = z.object({
  id: z.string(),
  number: z.string().nullable(),
  date: z.string(),
  total: z.number(),
  currency: z.string(),
  status: z.enum(InvoiceStatus),
  pdfUrl: z.string().nullable(),
  url: z.string().nullable(),
})

/** Plan po powrocie z checkoutu i czy płatność przeszła. */
export interface CheckoutConfirmation {
  plan: PlanCode
  paid: boolean
}

/** Adres strony Stripe (checkout albo portal klienta). */
export interface RedirectUrl {
  url: string
}
