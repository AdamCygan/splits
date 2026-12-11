import { createFileRoute } from '@tanstack/react-router'
import { CheckoutPage } from '#/features/billing/views/checkout-page'
import {
  isBillingInterval,
  BillingInterval,
} from '#/features/billing/domain/plans'
import { getLocale } from '#/i18n/locale'
import { billingMessages } from '#/i18n/messages/billing'
import { site } from '#/config/site'

interface CheckoutSearch {
  /** Płatność co miesiąc albo raz w roku (domyślnie: rok). */
  interval: BillingInterval
  canceled?: boolean
}

export const Route = createFileRoute('/app/checkout')({
  validateSearch: (search: Record<string, unknown>): CheckoutSearch => {
    const { interval: rawInterval, canceled: rawCanceled } = search

    const isKnownInterval = isBillingInterval(rawInterval)

    const interval = isKnownInterval ? rawInterval : BillingInterval.Year
    const wasCanceled =
      rawCanceled === true || rawCanceled === '1' || rawCanceled === 1

    const optionalCanceled = wasCanceled ? { canceled: true } : {}

    return {
      interval: interval,
      ...optionalCanceled,
    }
  },
  head: () => ({
    meta: [
      {
        title: `${billingMessages[getLocale()].checkout.seoTitle} | ${site.name}`,
      },
    ],
  }),
  component: CheckoutRoute,
})

function CheckoutRoute() {
  const { interval, canceled } = Route.useSearch()
  const navigate = Route.useNavigate()

  return (
    <CheckoutPage
      interval={interval}
      canceled={canceled === true}
      onIntervalChange={(next) =>
        void navigate({ search: { interval: next }, replace: true })
      }
    />
  )
}
