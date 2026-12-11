import { Link } from '@tanstack/react-router'
import { Check } from 'lucide-react'
import { Button } from '#/components/ui/button'
import {
  BillingInterval,
  PRO_PRICES,
  formatPrice,
} from '#/features/billing/domain/plans'
import { fmt } from '#/i18n/format'
import { useI18n, useMessages } from '#/i18n/context'
import { marketingMessages } from '#/i18n/messages/marketing'
import { cn } from '#/lib/utils'
import type { RegisterSearch } from '#/features/billing/domain/plans'
import { PlanCode } from '#/features/auth/data/dto'

export interface PricingSectionProps {
  headingLevel?: 2 | 3
}

enum TileId {
  Free = 'free',
  Month = 'month',
  Year = 'year',
}

const TILES: ReadonlyArray<TileId> = [TileId.Free, TileId.Month, TileId.Year]

const TILE_INTERVALS: Record<TileId.Month | TileId.Year, BillingInterval> = {
  [TileId.Month]: BillingInterval.Month,
  [TileId.Year]: BillingInterval.Year,
}

const AMOUNTS: Readonly<Record<TileId, number>> = {
  [TileId.Free]: 0,
  [TileId.Month]: PRO_PRICES[BillingInterval.Month],
  [TileId.Year]: PRO_PRICES[BillingInterval.Year],
}

/**
 * Trzy kafelki: Free, Pro miesięcznie i Pro rocznie. Oba warianty Pro mają te same
 * funkcje, różnią się tylko płatnością; roczny jest wyróżniony (2 miesiące gratis).
 * headingLevel: 3 pod nagłówkiem sekcji (landing), 2 gdy cennik jest całą stroną.
 */
export function PricingSection(props: PricingSectionProps) {
  const { headingLevel = 3 } = props

  const isSectionHeading = headingLevel === 2

  const PlanHeading = isSectionHeading ? 'h2' : 'h3'
  const messages = useMessages({ dictionary: marketingMessages }).pricing
  const { tag } = useI18n()
  const yearlyPerMonth = formatPrice({
    amount: Math.round((PRO_PRICES[BillingInterval.Year] / 12) * 100) / 100,
    tag,
  })

  return (
    <div>
      <div className="grid overflow-hidden rounded-2xl border border-line bg-surface md:grid-cols-3">
        {TILES.map((id) => {
          const tile = messages.tiles[id]
          const featured = id === TileId.Year
          const badge = featured ? messages.tiles.year.badge : null
          const hint = featured
            ? fmt({
                template: tile.hint,
                variables: { price: yearlyPerMonth },
              })
            : tile.hint
          const isFree = id === TileId.Free

          const featureListPlan = isFree ? PlanCode.Free : PlanCode.Pro

          const features = messages.features[featureListPlan]

          const featuredClasses = featured
            ? 'bg-[var(--ink-fixed)] text-white'
            : 'border-line not-last:border-b md:not-last:border-r md:not-last:border-b-0'
          const labelClassName = featured ? 'text-white/75' : 'text-ink-soft'
          const buttonVariant = isFree ? 'outline' : 'secondary'
          const linkSearch: RegisterSearch = isFree
            ? {}
            : { plan: PlanCode.Pro, interval: TILE_INTERVALS[id] }

          return (
            <div
              key={id}
              data-plan={id}
              className={cn('flex flex-col p-6 sm:p-8', featuredClasses)}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <PlanHeading className="type-heading text-2xl">
                  {tile.name}
                </PlanHeading>
                {badge && (
                  <span className="rounded-full bg-white/15 px-2.5 py-1 text-xs font-semibold text-white">
                    {badge}
                  </span>
                )}
              </div>
              <p className="mt-4 flex items-baseline gap-2">
                <span className="type-display text-5xl">
                  {formatPrice({ amount: AMOUNTS[id], tag })}
                </span>
                <span className={labelClassName}>{tile.period}</span>
              </p>
              <p className={cn('mt-1 min-h-5 text-sm', labelClassName)}>
                {hint}
              </p>
              <ul className="mt-6 flex-1 space-y-2.5">
                {features.map((feature) => {
                  const checkClasses = featured ? 'text-white' : 'text-wt-pair'

                  return (
                    <li key={feature} className="flex gap-2.5 text-[0.9375rem]">
                      <Check
                        aria-hidden
                        className={cn('mt-1 size-4 shrink-0', checkClasses)}
                      />
                      {feature}
                    </li>
                  )
                })}
              </ul>
              <Button
                asChild
                size="lg"
                variant={buttonVariant}
                className={cn(
                  'mt-8 w-full',
                  featured &&
                    'bg-white text-[var(--ink-fixed)] hover:bg-white/90',
                )}
              >
                <Link to="/register" search={linkSearch}>
                  {messages.cta[id]}
                </Link>
              </Button>
            </div>
          )
        })}
      </div>
      <p className="mt-4 text-center text-sm text-ink-soft">{messages.note}</p>
    </div>
  )
}
