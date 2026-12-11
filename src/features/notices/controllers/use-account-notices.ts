import { useQuery } from '@tanstack/react-query'
import { accountApi } from '#/features/account/data/client/api'
import type { User } from '#/features/auth/data/dto'
import { useBillingPortal } from '#/features/billing/controllers/use-billing'
import { billingQuery } from '#/features/billing/data/client/queries'
import { useDataMutation } from '#/shared/data/mutations'
import { useMessages } from '#/i18n/context'
import { fmt } from '#/i18n/format'
import { panelMessages } from '#/i18n/messages/panel'
import { accountNotices } from '../domain/notices'

export interface AccountNoticesViewModelProps {
  user: User
}

/**
 * ViewModel komunikatów o koncie: które pokazać i akcje (nowy link potwierdzający,
 * przejście do Stripe po aktualizację karty).
 */
export function useAccountNoticesViewModel(
  props: AccountNoticesViewModelProps,
) {
  const { user } = props

  const messages = useMessages({ dictionary: panelMessages }).notices
  const billing = useQuery({ ...billingQuery, enabled: !user.isDemo }).data
  const resend = useDataMutation({
    callback: () => accountApi.resendVerification(),
    options: {
      invalidate: [],
      success: fmt({
        template: messages.resent,
        variables: { email: user.email },
      }),
    },
  })
  const portal = useBillingPortal()

  const notices = accountNotices({
    user,
    subscriptionStatus: billing?.subscription?.status ?? null,
  })
  const resendValue = () => resend.mutate(undefined)

  return {
    email: user.email,
    notices,
    resending: resend.isPending,
    resent: resend.isSuccess,
    opening: portal.opening,
    resend: resendValue,
    updatePayment: portal.open,
  }
}

export type AccountNoticesViewModel = ReturnType<
  typeof useAccountNoticesViewModel
>
