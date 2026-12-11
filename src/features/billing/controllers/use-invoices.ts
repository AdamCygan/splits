import { useQuery } from '@tanstack/react-query'
import { invoicesQuery } from '#/features/billing/data/client/queries'
import { billingQuery } from '../data/client/queries'

export interface InvoicesViewModelProps {
  isDemo: boolean
}

/**
 * ViewModel faktur na stronie planu. Lista jest tylko przy włączonych płatnościach
 * (Stripe); konto demo nie ma faktur.
 */
export function useInvoicesViewModel(props: InvoicesViewModelProps) {
  const { isDemo } = props

  const enabled = useQuery({ ...billingQuery, enabled: !isDemo }).data?.enabled
  const invoices = useQuery({ ...invoicesQuery, enabled: enabled === true })

  const visible = enabled === true && !isDemo
  const invoicesValue = invoices.data ?? []

  return {
    visible,
    pending: invoices.isPending,
    failed: invoices.isError,
    invoices: invoicesValue,
  }
}

export type InvoicesViewModel = ReturnType<typeof useInvoicesViewModel>
