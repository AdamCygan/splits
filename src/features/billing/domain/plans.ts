import { isAdmin } from '#/shared/domain/roles'
import { PlanCode } from '#/features/auth/data/dto'

/** Wynik powrotu ze Stripe Checkout w adresie strony planu. */
export enum CheckoutResult {
  Success = 'success',
}

/**
 * Plany: jedno źródło dla landing page, cennika, koszyka i strony planu.
 * Free i Pro. Pro ma dwie płatności o tych samych funkcjach: co miesiąc albo raz w roku
 * (taniej). Kwoty zawierają VAT, jeśli dotyczy (ceny w Stripe mają tax_behavior=inclusive).
 * Ceny w Stripe tworzy `pnpm stripe:setup`.
 */
export type PlanId = PlanCode.Free | PlanCode.Pro

export enum BillingInterval {
  Month = 'month',
  Year = 'year',
}

export const BILLING_INTERVALS = Object.values(BillingInterval)

/** Ceny Pro w USD (z VAT). Roczna = 10 miesięcy, czyli 2 miesiące gratis. */
export const PRO_PRICES: Readonly<Record<BillingInterval, number>> = {
  [BillingInterval.Month]: 6,
  [BillingInterval.Year]: 60,
}

/** Ile miesięcy gratis daje płatność roczna względem miesięcznej. */
export const yearlyFreeMonths = () =>
  Math.round(
    (PRO_PRICES[BillingInterval.Month] * 12 -
      PRO_PRICES[BillingInterval.Year]) /
      PRO_PRICES[BillingInterval.Month],
  )

export const isBillingInterval = (value: unknown): value is BillingInterval =>
  value === BillingInterval.Month || value === BillingInterval.Year

export interface Plan {
  id: PlanId
  name: string
}

/** Nazwy planów: nazwy własne, takie same w każdym języku. */
export const PLAN_NAMES: Readonly<Record<PlanCode, string>> = {
  [PlanCode.Free]: 'Free',
  [PlanCode.Pro]: 'Pro',
  [PlanCode.Lifetime]: 'Lifetime',
}

export const plans: ReadonlyArray<Plan> = [
  { id: PlanCode.Free, name: PLAN_NAMES[PlanCode.Free] },
  { id: PlanCode.Pro, name: PLAN_NAMES[PlanCode.Pro] },
]

export interface PlanByIdProps {
  id: PlanId
}

export const planById = (props: PlanByIdProps) => {
  const { id } = props

  return plans.find((plan) => plan.id === id)!
}

export interface ProAccessUser {
  plan: PlanCode
  roles: number
}

export interface HasProAccessProps {
  user: ProAccessUser | null | undefined
}

/**
 * Pełny dostęp do funkcji Pro: płatny plan (Pro, Lifetime) albo konto administratora.
 * Administrator nie płaci za własną aplikację, a jego plan w bazie zostaje bez zmian.
 */
export const hasProAccess = (props: HasProAccessProps) => {
  const { user } = props

  return (
    !!user && (user.plan !== PlanCode.Free || isAdmin({ roles: user.roles }))
  )
}

/**
 * Limity planu Free (egzekwowane też przez API). Free pokazuje wszystkie ekrany, ale na krótkim
 * oknie: trzy dni historii, wbudowane typy pracy i statusy, jedna przestrzeń, jeden projekt,
 * dwa szablony.
 * Eksport CSV i przypomnienia e-mail są tylko w Pro (Free nie dostaje żadnych powiadomień e-mail,
 * tylko wiadomości o koncie i bezpieczeństwie).
 */
export const FREE_LIMITS = {
  historyDays: 3,
  customWorkTypes: 0,
  workspaces: 1,
  projects: 1,
  quickTemplates: 2,
  /** Domyślne statusy nowego konta (Do zrobienia, W trakcie, Do review, Gotowe). */
  statuses: 4,
} as const

export interface RenewalDateProps {
  interval: BillingInterval
  from?: Date
}

/** Dzień, w którym kończy się okres opłacony dziś. */
export function renewalDate(props: RenewalDateProps) {
  const { interval, from = new Date() } = props

  const isYear = interval === BillingInterval.Year

  const months = isYear ? 12 : 1
  const date = new Date(from)
  const day = date.getDate()

  date.setDate(1)
  date.setMonth(date.getMonth() + months)
  // Jak Stripe: 31 stycznia + miesiąc to ostatni dzień lutego, nie 3 marca.
  const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()

  date.setDate(Math.min(day, lastDay))

  return date
}

export interface FormatPriceProps {
  amount: number
  tag: string
}

export function formatPrice(props: FormatPriceProps) {
  const { amount, tag } = props

  const amountIsInteger = Number.isInteger(amount)

  const maximumFractionDigits = amountIsInteger ? 0 : 2

  return new Intl.NumberFormat(tag, {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits,
  }).format(amount)
}

/** Ile czego konto Free ma teraz (aktywne projekty, szablony, statusy, własne rodzaje pracy). */
export interface FreeUsageCounts {
  projects: number
  quickTemplates: number
  statuses: number
  customWorkTypes: number
}

export type FreeUsageKey = keyof FreeUsageCounts

export interface FreeUsageRow {
  key: FreeUsageKey
  used: number
  limit: number
  /** Limit wyczerpany: dodanie kolejnego wymaga Pro. */
  full: boolean
}

const USAGE_KEYS: ReadonlyArray<FreeUsageKey> = [
  'projects',
  'quickTemplates',
  'statuses',
  'customWorkTypes',
]

export interface FreeUsageProps {
  counts: FreeUsageCounts
}

/** Wykorzystanie limitów planu Free, w stałej kolejności (do paska na stronie planu). */
export const freeUsage = (props: FreeUsageProps): Array<FreeUsageRow> => {
  const { counts } = props

  return USAGE_KEYS.map((key) => ({
    key,
    used: counts[key],
    limit: FREE_LIMITS[key],
    full: counts[key] >= FREE_LIMITS[key],
  }))
}

/** Parametry strony rejestracji: plan Pro wybrany na stronie cennika. */
export interface RegisterSearch {
  plan?: PlanCode.Pro
  interval?: BillingInterval
}
