import { createFileRoute } from '@tanstack/react-router'
import { PlanSettings } from '#/features/billing/views/plan-settings'
import { getLocale } from '#/i18n/locale'
import { settingsMessages } from '#/i18n/messages/settings'
import { site } from '#/config/site'
import { CheckoutResult } from '#/features/billing/domain/plans'

/** Powrót ze Stripe Checkout: ?checkout=success&session_id=cs_… */
interface PlanSearch {
  checkout?: CheckoutResult.Success
  session_id?: string
}

export const Route = createFileRoute('/app/settings/plan')({
  validateSearch: (search: Record<string, unknown>): PlanSearch => {
    const { checkout: rawCheckout, session_id: rawSessionId } = search

    const isCheckoutReturn =
      rawCheckout === 'success' &&
      typeof rawSessionId === 'string' &&
      /^cs_\w+$/.test(rawSessionId)

    const validSearch: PlanSearch = isCheckoutReturn
      ? { checkout: CheckoutResult.Success, session_id: rawSessionId }
      : {}

    return validSearch
  },
  head: () => ({
    meta: [
      {
        title: `${settingsMessages[getLocale()].sections.plan.title} | ${site.name}`,
      },
    ],
  }),
  component: PlanRoute,
})

function PlanRoute() {
  const { session_id: sessionId } = Route.useSearch()

  return <PlanSettings checkoutSession={sessionId ?? null} />
}
