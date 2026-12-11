import { billingApi } from './api'
import { queryOptions } from '@tanstack/react-query'
import { unwrap } from '#/lib/api-client'
import { keys } from '#/shared/data/query-keys'

export const billingKeys = { status: ['billing', 'status'] as const }

export const billingQuery = queryOptions({
  queryKey: billingKeys.status,
  queryFn: () => unwrap({ promise: billingApi.status() }),
})

export const invoicesQuery = queryOptions({
  queryKey: keys.invoices,
  queryFn: () => unwrap({ promise: billingApi.invoices() }),
})

export interface CheckoutSyncQueryProps {
  sessionId: string
}

/** Potwierdzenie płatności po powrocie ze Stripe (raz na sesję Checkout). */
export const checkoutSyncQuery = (props: CheckoutSyncQueryProps) => {
  const { sessionId } = props

  return queryOptions({
    queryKey: ['billing', 'sync', sessionId],
    queryFn: () => unwrap({ promise: billingApi.sync(sessionId) }),
    retry: 2,
    staleTime: Infinity,
  })
}
