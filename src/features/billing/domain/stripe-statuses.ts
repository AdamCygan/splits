/** Status subskrypcji w Stripe (Subscription.status), zapisywany w subscriptions.status. */
export enum SubscriptionStatus {
  Active = 'active',
  Trialing = 'trialing',
  PastDue = 'past_due',
  Unpaid = 'unpaid',
  Canceled = 'canceled',
  Incomplete = 'incomplete',
  IncompleteExpired = 'incomplete_expired',
  Paused = 'paused',
}

/** Status faktury w Stripe (Invoice.status). */
export enum InvoiceStatus {
  Draft = 'draft',
  Open = 'open',
  Paid = 'paid',
  Uncollectible = 'uncollectible',
  Void = 'void',
}

/** Subskrypcja trwa i daje Pro (także z zaległą płatnością, dopóki Stripe jej nie zakończy). */
export const ACTIVE_SUBSCRIPTION_STATUSES: ReadonlyArray<SubscriptionStatus> = [
  SubscriptionStatus.Active,
  SubscriptionStatus.Trialing,
  SubscriptionStatus.PastDue,
]

/** Subskrypcja płacona bez zaległości (do przychodu w statystykach). */
export const PAYING_SUBSCRIPTION_STATUSES: ReadonlyArray<SubscriptionStatus> = [
  SubscriptionStatus.Active,
  SubscriptionStatus.Trialing,
]

/** Nieudana płatność, przy której subskrypcja jeszcze trwa. */
export const PAYMENT_PROBLEM_STATUSES: ReadonlyArray<SubscriptionStatus> = [
  SubscriptionStatus.PastDue,
  SubscriptionStatus.Unpaid,
]

const SUBSCRIPTION_STATUSES: ReadonlyArray<string> =
  Object.values(SubscriptionStatus)
const INVOICE_STATUSES: ReadonlyArray<string> = Object.values(InvoiceStatus)

export const isSubscriptionStatus = (
  value: string,
): value is SubscriptionStatus => SUBSCRIPTION_STATUSES.includes(value)

export const isInvoiceStatus = (value: string): value is InvoiceStatus =>
  INVOICE_STATUSES.includes(value)

export interface StatusProps {
  status: SubscriptionStatus | null | undefined
}

/** Subskrypcja trwa (patrz ACTIVE_SUBSCRIPTION_STATUSES). */
export const isActiveSubscription = (props: StatusProps) => {
  const { status } = props

  const isActive =
    status != null && ACTIVE_SUBSCRIPTION_STATUSES.includes(status)

  return isActive
}

/** Płatność się nie udała, a subskrypcja jeszcze trwa. */
export const isPaymentProblem = (props: StatusProps) => {
  const { status } = props

  const hasProblem = status != null && PAYMENT_PROBLEM_STATUSES.includes(status)

  return hasProblem
}
