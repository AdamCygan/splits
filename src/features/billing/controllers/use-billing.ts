import { useEffect } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { useCurrentUser } from '#/features/auth/data/client/session'
import { track } from '#/integrations/posthog/analytics'
import { unwrap } from '#/lib/api-client'
import { useFailureHandler } from '#/shared/data/failures'
import type { R } from '#/shared/data/http'
import { billingApi } from '../data/client/api'
import type { BillingStatus } from '../data/dto'
import { billingQuery, checkoutSyncQuery } from '../data/client/queries'
import type { BillingInterval } from '../domain/plans'
import { isAdmin } from '#/shared/domain/roles'
import { PlanCode } from '#/features/auth/data/dto'
import type { RedirectUrl } from '#/features/billing/data/dto'
import { accountKeys } from '#/features/account/data/client/query-keys'
import { billingKeys } from '#/features/billing/data/client/query-keys'

interface StripeRedirectProps<T> {
  open: (argument: T) => R<RedirectUrl>
}

/**
 * Przejście do Stripe (Checkout albo Customer Portal): pełne przekierowanie,
 * więc przycisk zostaje zablokowany aż do opuszczenia strony.
 */
function useStripeRedirect<T>(props: StripeRedirectProps<T>) {
  const { open } = props

  const handleFailure = useFailureHandler()

  return useMutation({
    mutationFn: async (argument: T) => {
      const { url } = await unwrap({ promise: open(argument) })

      window.location.assign(url)
      // Czekamy na nawigację, żeby przycisk nie odblokował się tuż przed przejściem.
      await new Promise(() => undefined)
    },
    onError: handleFailure,
  })
}

export interface OwnsProProps {
  status: BillingStatus | undefined
  isAdminAccount: boolean
}

/** Czy konto już ma Pro (albo więcej): wtedy koszyk odsyła do ustawień planu. */
export const ownsPro = (props: OwnsProProps) => {
  const { status, isAdminAccount } = props

  return (
    isAdminAccount ||
    status?.plan === PlanCode.Lifetime ||
    status?.plan === PlanCode.Pro ||
    (status?.subscription?.active === true &&
      status.subscription.plan === PlanCode.Pro)
  )
}

/** Koszyk: stan płatności, czy Pro już jest, i przejście do Stripe Checkout. */
export function useCheckout() {
  const billing = useQuery(billingQuery)
  const isAdminAccount = isAdmin({ roles: useCurrentUser()?.roles ?? 0 })
  const checkout = useStripeRedirect({
    open: (interval: BillingInterval) => billingApi.checkout(interval),
  })

  const owned = ownsPro({ status: billing.data, isAdminAccount })
  const pay = (interval: BillingInterval) => checkout.mutate(interval)

  return {
    status: billing.data,
    owned,
    pay,
    redirecting: checkout.isPending,
  }
}

/** Stripe Customer Portal: faktury, karta, zmiana okresu i wyłączenie odnowienia. */
export function useBillingPortal() {
  const portal = useStripeRedirect({ open: () => billingApi.portal() })

  const open = () => portal.mutate(undefined)

  return { open, opening: portal.isPending }
}

export interface CheckoutReturnProps {
  sessionId: string
}

/**
 * Powrót z płatności: od razu pytamy serwer o sesję (webhook bywa wolniejszy),
 * odświeżamy plan i czyścimy adres, żeby odświeżenie strony nie powtarzało tego kroku.
 */
export function useCheckoutReturn(props: CheckoutReturnProps) {
  const { sessionId } = props

  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const sync = useQuery(checkoutSyncQuery({ sessionId }))

  useEffect(() => {
    if (!sync.data) {
      return
    }

    void queryClient.invalidateQueries({ queryKey: accountKeys.me })
    void queryClient.invalidateQueries({ queryKey: billingKeys.status })
    track({ event: 'checkout_completed', properties: { plan: sync.data.plan } })
    void navigate({ to: '/app/settings/plan', search: {}, replace: true })
  }, [sync.data, queryClient, navigate])

  const paid =
    sync.data?.plan === PlanCode.Pro || sync.data?.plan === PlanCode.Lifetime

  return {
    pending: sync.isPending,
    paid,
  }
}
