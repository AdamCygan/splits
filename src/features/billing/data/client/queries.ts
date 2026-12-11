import { billingApi } from './api'
import { queryOptions } from '@tanstack/react-query'
import { unwrap } from '#/lib/api-client'
import { billingKeys } from './query-keys'

export const billingQuery = queryOptions({
  queryKey: billingKeys.status,
  queryFn: () => unwrap({ promise: billingApi.status() }),
})

export const invoicesQuery = queryOptions({
  queryKey: billingKeys.invoices,
  queryFn: () => unwrap({ promise: billingApi.invoices() }),
})

export interface CheckoutSyncQueryProps {
  sessionId: string
}

/** Potwierdzenie płatności po powrocie ze Stripe (raz na sesję Checkout). */
export const checkoutSyncQuery = (props: CheckoutSyncQueryProps) => {
  const { sessionId } = props

  return queryOptions({
    queryKey: billingKeys.sync(sessionId),
    queryFn: () => unwrap({ promise: billingApi.sync(sessionId) }),
    retry: 2,
    staleTime: Infinity,
  })
}
