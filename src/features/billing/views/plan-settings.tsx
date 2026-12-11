import { Link } from '@tanstack/react-router'
import { PlanCode } from '#/features/auth/data/dto'
import { useQuery } from '@tanstack/react-query'
import { ArrowRight, Check, ExternalLink } from 'lucide-react'
import { Button, buttonVariants } from '#/components/ui/button'
import { Badge, BadgeTone } from '#/components/ui/controls'
import { InvoicesCard } from '#/features/billing/views/invoices'
import {
  FREE_LIMITS,
  PRO_PRICES,
  formatPrice,
  PLAN_NAMES,
  BillingInterval,
} from '#/features/billing/domain/plans'
import { ProgressBar, ProgressTone } from '#/components/ui/progress-bar'
import { useFreeUsage } from '../controllers/use-free-usage'
import { billingQuery } from '#/features/billing/data/client/queries'
import { useI18n, useMessages } from '#/i18n/context'
import { fmt, formatDate } from '#/i18n/format'
import { billingMessages } from '#/i18n/messages/billing'
import { marketingMessages } from '#/i18n/messages/marketing'
import { settingsMessages } from '#/i18n/messages/settings'
import { cn } from '#/lib/utils'
import { meQuery } from '#/features/account/data/client/queries'
import { useBillingPortal, useCheckoutReturn } from '../controllers/use-billing'
import {
  DemoNotice,
  QueryView,
  SectionHeader,
  SettingsCard,
} from '#/features/settings/views/ui'
import { isAdmin } from '#/shared/domain/roles'
import { SubscriptionStatus } from '#/features/billing/domain/stripe-statuses'

export interface PlanSettingsProps {
  checkoutSession: string | null
}

export function PlanSettings(props: PlanSettingsProps) {
  const { checkoutSession } = props

  const messages = useMessages({ dictionary: settingsMessages })

  return (
    <div className="space-y-6">
      <SectionHeader
        title={messages.plan.title}
        lead={messages.sections.plan.text}
      />
      {checkoutSession && <CheckoutReturn sessionId={checkoutSession} />}
      <QueryView query={meQuery} skeletonRows={3}>
        {(user) => {
          const isAdminUser = isAdmin({ roles: user.roles })

          return (
            <>
              {user.isDemo && <DemoNotice />}
              <PlanDetails planId={user.plan} admin={isAdminUser} />
              <InvoicesCard isDemo={user.isDemo} />
            </>
          )
        }}
      </QueryView>
    </div>
  )
}

interface CheckoutReturnProps {
  sessionId: string
}

/**
 * Powrót z płatności: od razu pytamy serwer o sesję (webhook bywa wolniejszy),
 * odświeżamy plan i czyścimy adres, żeby odświeżenie strony nie powtarzało tego kroku.
 */
function CheckoutReturn(props: CheckoutReturnProps) {
  const { sessionId } = props

  const messages = useMessages({ dictionary: billingMessages }).plan
  const { pending, paid } = useCheckoutReturn({ sessionId })
  if (pending) {
    return null
  }

  const paidClasses = paid
    ? 'border-[color-mix(in_oklab,var(--success,#16794a)_35%,transparent)] bg-[color-mix(in_oklab,var(--success,#16794a)_8%,var(--surface))]'
    : 'border-line bg-muted/50'
  const paidView = paid ? (
    <>
      <h2 className="type-heading text-xl">{messages.thanksTitle}</h2>
      <p className="mt-1 text-ink-soft">{messages.thanksText}</p>
    </>
  ) : (
    <p>{messages.pending}</p>
  )

  return (
    <section
      role="status"
      className={cn('rounded-2xl border p-5', paidClasses)}
    >
      {paidView}
    </section>
  )
}

interface PlanDetailsProps {
  /** Plan zapisany na koncie (administrator może mieć w bazie Free). */
  planId: PlanCode
  /** Konto administratora: wszystkie funkcje Pro bez płatności, jak Lifetime. */
  admin?: boolean
}

interface DayProps {
  isoDate: string
}

function PlanDetails(props: PlanDetailsProps) {
  const { planId, admin = false } = props

  const messages = useMessages({ dictionary: settingsMessages }).plan
  const copy = useMessages({ dictionary: billingMessages }).plan
  const pricing = useMessages({ dictionary: marketingMessages }).pricing
  const { tag, locale } = useI18n()
  const billing = useQuery(billingQuery).data
  const portal = useBillingPortal()
  const isFree = !admin && planId === PlanCode.Free
  const hasProForGood = admin || planId === PlanCode.Lifetime

  const planName = admin ? copy.adminPlan : PLAN_NAMES[planId]
  const featureListPlan = isFree ? PlanCode.Free : PlanCode.Pro

  const featureList = pricing.features[featureListPlan]
  const subscription = billing?.subscription

  const day = (props: DayProps) => {
    const { isoDate } = props

    return formatDate({
      locale,
      date: isoDate.slice(0, 10),
      options: {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      },
    })
  }

  const badgeTone = isFree ? BadgeTone.Muted : BadgeTone.Success
  const interval = subscription?.interval
  const isMonth = interval === BillingInterval.Month

  const billedLabel = isMonth ? copy.billedMonthly : copy.billedYearly
  const isPastDue = subscription?.status === SubscriptionStatus.PastDue

  const cancelsAtPeriodEnd = subscription?.cancelAtPeriodEnd
  const periodEndTemplate = cancelsAtPeriodEnd ? copy.endsOn : copy.renewsOn

  const renewalText = isPastDue
    ? copy.pastDue
    : subscription?.currentPeriodEnd
      ? fmt({
          template: periodEndTemplate,
          variables: {
            date: day({ isoDate: subscription.currentPeriodEnd }),
          },
        })
      : null
  const proForGoodNote = admin ? copy.adminNote : copy.lifetimeNote
  const manageLabel = portal.opening ? copy.opening : copy.manage

  const showsRenewal = subscription && planId === PlanCode.Pro
  const showsBillingInterval = subscription?.interval && !isPastDue

  return (
    <>
      <SettingsCard
        title={messages.current}
        actions={<Badge tone={badgeTone}>{planName}</Badge>}
      >
        {showsRenewal && (
          <p
            className={cn(
              'mb-4 text-sm font-medium',
              isPastDue && 'text-destructive',
            )}
          >
            {showsBillingInterval && (
              <span className="block text-ink-soft">{billedLabel}</span>
            )}
            {renewalText}
          </p>
        )}
        <ul className="space-y-2">
          {featureList.map((feature) => (
            <li key={feature} className="flex gap-2">
              <Check
                aria-hidden
                className="mt-0.5 size-4 shrink-0 text-[var(--success,#16794a)]"
              />
              <span>{feature}</span>
            </li>
          ))}
        </ul>
        {hasProForGood && (
          <p className="mt-6 border-t border-line pt-5 text-ink-soft">
            {proForGoodNote}
          </p>
        )}
      </SettingsCard>

      {isFree && <FreeUsageCard />}

      {isFree && (
        <SettingsCard title={messages.upgradeTitle} lead={messages.upgradeLead}>
          <div className="flex flex-wrap gap-3">
            <Link
              to="/app/checkout"
              search={{ interval: BillingInterval.Year }}
              className={buttonVariants()}
            >
              {fmt({
                template: copy.buyPro.year,
                variables: {
                  price: formatPrice({
                    amount: PRO_PRICES[BillingInterval.Year],
                    tag,
                  }),
                },
              })}
            </Link>
            <Link
              to="/app/checkout"
              search={{ interval: BillingInterval.Month }}
              className={buttonVariants({ variant: 'outline' })}
            >
              {fmt({
                template: copy.buyPro.month,
                variables: {
                  price: formatPrice({
                    amount: PRO_PRICES[BillingInterval.Month],
                    tag,
                  }),
                },
              })}
            </Link>
          </div>
          <p className="mt-2 text-sm text-ink-soft">{copy.buyProHint}</p>
        </SettingsCard>
      )}

      {subscription && (
        <SettingsCard title={copy.manage} lead={copy.manageHint}>
          <Button
            variant="outline"
            disabled={portal.opening}
            aria-busy={portal.opening}
            onClick={portal.open}
          >
            <ExternalLink aria-hidden className="size-4" />
            {manageLabel}
          </Button>
        </SettingsCard>
      )}

      <Link
        to="/pricing"
        className="inline-flex items-center gap-1.5 font-medium underline underline-offset-4"
      >
        {messages.comparePlans}
        <ArrowRight aria-hidden className="size-4" />
      </Link>
    </>
  )
}

/** Wiersz bez licznika: ograniczenie Free opisane słowami. */
interface UsageNote {
  label: string
  value: string
}

/** Ile z limitów Free jest już zajęte; wyczerpane limity wyróżnione. */
function FreeUsageCard() {
  const messages = useMessages({ dictionary: billingMessages }).usage
  const rows = useFreeUsage()

  const proOnlyRows: ReadonlyArray<UsageNote> = [
    {
      label: messages.history,
      value: fmt({
        template: messages.historyValue,
        variables: { days: FREE_LIMITS.historyDays },
      }),
    },
    { label: messages.reminders, value: messages.proOnly },
    { label: messages.csv, value: messages.proOnly },
  ]

  return (
    <SettingsCard title={messages.title} lead={messages.lead}>
      <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
        {rows?.map((row) => {
          const noLimit = row.limit === 0

          const limitText = noLimit
            ? messages.none
            : fmt({
                template: messages.count,
                variables: { used: row.used, limit: row.limit },
              })
          const progressBarTone = row.full
            ? ProgressTone.Warn
            : ProgressTone.Ink

          const hasLimit = row.limit > 0

          return (
            <div
              key={row.key}
              className="grid grid-cols-[1fr_auto] items-baseline gap-x-3"
            >
              <dt className="text-sm">{messages.rows[row.key]}</dt>
              <dd
                className={cn(
                  'text-sm font-medium tabular-nums',
                  row.full && 'font-semibold',
                )}
              >
                {limitText}
              </dd>
              {hasLimit && (
                <dd className="col-span-2 mt-2">
                  <ProgressBar
                    value={(row.used / row.limit) * 100}
                    tone={progressBarTone}
                  />
                </dd>
              )}
            </div>
          )
        })}
        {proOnlyRows.map(({ label, value }) => (
          <div
            key={label}
            className="grid grid-cols-[1fr_auto] items-baseline gap-x-3"
          >
            <dt className="text-sm">{label}</dt>
            <dd className="text-sm font-medium">{value}</dd>
          </div>
        ))}
      </dl>
    </SettingsCard>
  )
}
