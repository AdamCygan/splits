import { ExternalLink } from 'lucide-react'
import { Button } from '#/components/ui/button'
import { Badge, BadgeTone } from '#/components/ui/controls'
import { Panel } from '#/components/ui/panel'
import { isPaymentProblem } from '#/features/billing/domain/stripe-statuses'
import { InvoicesTable } from '#/features/billing/views/invoices'
import { useI18n, useMessages } from '#/i18n/context'
import { fmt, formatDate } from '#/i18n/format'
import { adminMessages } from '#/i18n/messages/admin'
import type { SectionProps } from './account-section'

export interface DayProps {
  value: string
}

/** Subskrypcja, link do klienta w Stripe i faktury (ładowane na żądanie, z wpisem w dzienniku). */
export function BillingSection(props: SectionProps) {
  const { viewModel } = props

  const messages = useMessages({ dictionary: adminMessages }).user.billing
  const { locale } = useI18n()
  const user = viewModel.user
  const hasNoBilling = !user || user.isDemo
  if (hasNoBilling) {
    return null
  }

  const subscription = user.subscription

  const day = (props: DayProps) => {
    const { value } = props

    return formatDate({ locale, date: new Date(value) })
  }

  const hasPaymentProblem = isPaymentProblem({ status: subscription?.status })
  const stripeUrl = user.billing.stripeUrl
  const hasStripeLink = stripeUrl && user.billing.stripeCustomerId

  const isActiveSubscription = subscription?.active
  const statusTone = hasPaymentProblem
    ? BadgeTone.Warning
    : isActiveSubscription
      ? BadgeTone.Success
      : BadgeTone.Muted
  const cancelsAtPeriodEnd = subscription?.cancelAtPeriodEnd
  const periodTemplate = cancelsAtPeriodEnd ? messages.ends : messages.renews

  const subscriptionView = subscription ? (
    <>
      <Badge tone={statusTone}>
        {messages.status[subscription.status] ?? subscription.status}
      </Badge>
      {subscription.currentPeriodEnd &&
        fmt({
          template: periodTemplate,
          variables: {
            date: day({ value: subscription.currentPeriodEnd }),
          },
        })}
    </>
  ) : (
    messages.none
  )
  const stripeLinkView = hasStripeLink ? (
    <a
      href={stripeUrl}
      target="_blank"
      rel="noreferrer noopener"
      className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium underline-offset-4 hover:underline"
    >
      <ExternalLink aria-hidden className="size-4" />
      {messages.stripe}
      <span className="sr-only"> ({user.billing.stripeCustomerId})</span>
    </a>
  ) : (
    <p className="mt-3 text-sm text-ink-soft">{messages.noCustomer}</p>
  )
  const showInvoicesView = viewModel.showInvoices ? (
    viewModel.invoicesPending ? (
      <div
        aria-hidden
        className="mt-3 h-20 animate-pulse rounded-lg bg-muted"
      />
    ) : (
      <div className="mt-3">
        <InvoicesTable
          invoices={viewModel.invoices}
          caption={messages.invoices}
        />
      </div>
    )
  ) : (
    <div className="mt-2 flex flex-wrap items-center gap-3">
      <Button size="sm" variant="outline" onClick={viewModel.loadInvoices}>
        {messages.showInvoices}
      </Button>
      <p className="text-sm text-ink-soft">{messages.invoicesHint}</p>
    </div>
  )

  const enabledView = !user.billing.enabled ? (
    <p className="text-sm text-ink-soft">{messages.off}</p>
  ) : (
    <>
      <dl className="text-[0.9375rem]">
        <dt className="text-sm text-ink-soft">{messages.subscription}</dt>
        <dd className="flex flex-wrap items-center gap-2 font-medium">
          {subscriptionView}
        </dd>
      </dl>
      {stripeLinkView}
      {user.billing.stripeCustomerId && (
        <div className="mt-5 border-t border-line pt-5">
          <h3 className="font-semibold">{messages.invoices}</h3>
          {showInvoicesView}
        </div>
      )}
    </>
  )

  return <Panel title={messages.title}>{enabledView}</Panel>
}
