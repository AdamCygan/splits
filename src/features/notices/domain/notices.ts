import type { User } from '#/features/auth/data/dto'
import type { SubscriptionStatus } from '#/features/billing/domain/stripe-statuses'
import { isPaymentProblem } from '#/features/billing/domain/stripe-statuses'

export enum AccountNotice {
  Unverified = 'unverified',
  PastDue = 'pastDue',
}

export interface AccountNoticesInput {
  user: Pick<User, 'emailVerified' | 'isDemo'>
  /** Status subskrypcji ze Stripe; null = brak subskrypcji. */
  subscriptionStatus: SubscriptionStatus | null
}

/**
 * Komunikaty nad stroną panelu, od najważniejszego: nieudana płatność (Pro się wyłączy),
 * potem niepotwierdzony e-mail. Konto demo nie dostaje żadnego.
 */
export function accountNotices(
  props: AccountNoticesInput,
): Array<AccountNotice> {
  const { user, subscriptionStatus } = props

  if (user.isDemo) {
    return []
  }

  const hasPaymentProblem = isPaymentProblem({ status: subscriptionStatus })

  const pastDues = hasPaymentProblem ? [AccountNotice.PastDue] : []
  const unverifieds = user.emailVerified ? [] : [AccountNotice.Unverified]

  return [...pastDues, ...unverifieds]
}
