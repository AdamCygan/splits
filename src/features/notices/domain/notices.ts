import type { User } from '#/features/auth/data/dto'
import { isPaymentProblem } from '#/features/admin/domain/admin'

export enum AccountNotice {
  Unverified = 'unverified',
  PastDue = 'pastDue',
}

export interface AccountNoticesInput {
  user: Pick<User, 'emailVerified' | 'isDemo'>
  /** Status subskrypcji ze Stripe; null = brak subskrypcji. */
  subscriptionStatus: string | null
}

/**
 * Komunikaty nad stroną panelu, od najważniejszego: nieudana płatność (Pro się wyłączy),
 * potem niepotwierdzony e-mail. Konto demo nie dostaje żadnego.
 */
export function accountNotices({
  user,
  subscriptionStatus,
}: AccountNoticesInput): Array<AccountNotice> {
  if (user.isDemo) {
    return []
  }

  return [
    ...(isPaymentProblem({ status: subscriptionStatus })
      ? [AccountNotice.PastDue]
      : []),
    ...(user.emailVerified ? [] : [AccountNotice.Unverified]),
  ]
}
