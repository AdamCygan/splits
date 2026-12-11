import { PlanCode } from '#/features/auth/data/dto'
import Stripe from 'stripe'
import { serverEnv } from '#/server/env'
import { ApiError } from '#/server/http/errors'
import {
  isBillingInterval,
  BillingInterval,
} from '#/features/billing/domain/plans'
import { ErrorCode } from '#/shared/domain/error-code'
import { ErrorReason } from '#/shared/domain/error-reason'

interface CachedPrice {
  id: string
  at: number
}

/**
 * Klient Stripe tworzony leniwie (bez klucza aplikacja działa, tylko bez płatności).
 * Testy podmieniają go na fałszywy przez setStripeClient().
 */
let client: Stripe | null = null

export function stripe(): Stripe {
  if (client) {
    return client
  }

  if (!serverEnv.stripe) {
    throw new ApiError(ErrorReason.BillingUnavailable, ErrorCode.Unavailable)
  }

  client = new Stripe(serverEnv.stripe.secretKey, {
    maxNetworkRetries: 2,
    timeout: 20_000,
    appInfo: { name: 'Timeblame' },
  })

  return client
}

export interface SetStripeClientProps {
  fake: Stripe | null
}

/** Tylko testy: fałszywy klient (np. bez sieci). null przywraca prawdziwy. */
export function setStripeClient(props: SetStripeClientProps) {
  const { fake } = props

  client = fake
}

export const billingEnabled = () => serverEnv.stripe !== null || client !== null

/** Ceny w Stripe mają stałe lookup key, więc w kodzie nie trzeba trzymać id cen (price_…). */
export const PRICE_LOOKUP_KEYS: Readonly<Record<BillingInterval, string>> = {
  [BillingInterval.Month]: 'timeblame_pro_monthly',
  [BillingInterval.Year]: 'timeblame_pro_yearly',
}
/** Dawna cena roczna (24 USD): obecni subskrybenci zostają na niej z pełnym Pro. */
const LEGACY_PRO_KEYS = ['splits_pro_yearly']

const priceCache = new Map<BillingInterval, CachedPrice>()

interface PriceOverrideProps {
  interval: BillingInterval
}

const priceOverride = (props: PriceOverrideProps) => {
  const { interval } = props

  const isMonth = interval === BillingInterval.Month

  const priceId = isMonth
    ? serverEnv.stripe?.priceProMonthly
    : serverEnv.stripe?.priceProYearly

  return priceId
}

export interface PriceForProps {
  interval: BillingInterval
}

/** Id aktualnej ceny Pro dla interwału (zmienna STRIPE_PRICE_PRO_* albo lookup key, cache 10 min). */
export async function priceFor(props: PriceForProps): Promise<string> {
  const { interval } = props

  const override = priceOverride({ interval })
  if (override) {
    return override
  }

  const cached = priceCache.get(interval)
  const isCacheFresh = cached && Date.now() - cached.at < 10 * 60_000
  if (isCacheFresh) {
    return cached.id
  }

  const prices = await stripe()
    .prices.list({
      lookup_keys: [PRICE_LOOKUP_KEYS[interval]],
      active: true,
      limit: 1,
    })
    .catch(() => {
      throw new ApiError(ErrorReason.BillingFailed, ErrorCode.UpstreamFailed)
    })
  const price = prices.data[0]
  if (!price) {
    throw new ApiError(ErrorReason.BillingUnavailable, ErrorCode.Unavailable)
  }

  priceCache.set(interval, { id: price.id, at: Date.now() })

  return price.id
}

interface PriceInfo extends Pick<Stripe.Price, 'id' | 'lookup_key'> {
  metadata?: Stripe.Metadata | null
  recurring?: Pick<Stripe.Price.Recurring, 'interval'> | null
}

export interface PlanForPriceProps {
  price: PriceInfo
}

/**
 * Plan wynikający z ceny subskrypcji: lookup key (obecny albo dawny), metadata.plan (starsze ceny
 * po zmianie kwoty tracą lookup key, ale zachowują metadane) albo id z konfiguracji.
 */
export function planForPrice(props: PlanForPriceProps) {
  const { price } = props

  const keys = [...Object.values(PRICE_LOOKUP_KEYS), ...LEGACY_PRO_KEYS]
  const isKnownKey = price.lookup_key && keys.includes(price.lookup_key)
  if (isKnownKey) {
    return PlanCode.Pro
  }

  const isProPrice = price.metadata?.plan === PlanCode.Pro
  if (isProPrice) {
    return PlanCode.Pro
  }

  const overrides = [
    serverEnv.stripe?.priceProMonthly,
    serverEnv.stripe?.priceProYearly,
  ]
  const isOverride = overrides.includes(price.id)
  if (isOverride) {
    return PlanCode.Pro
  }

  return null
}

export interface IntervalOfPriceProps {
  price: PriceInfo
}

/** Interwał płatności ceny (miesięczny albo roczny); inne interwały nie występują. */
export function intervalOfPrice(
  props: IntervalOfPriceProps,
): BillingInterval | null {
  const { price } = props

  const interval = price.recurring?.interval
  const isKnownInterval = isBillingInterval(interval)
  if (isKnownInterval) {
    return interval
  }

  // Bez danych o okresie: rozpoznaj po lookup key (stare ceny były tylko roczne).
  const isMonthlyKey =
    price.lookup_key === PRICE_LOOKUP_KEYS[BillingInterval.Month]
  if (isMonthlyKey) {
    return BillingInterval.Month
  }

  const isYearlyKey =
    price.lookup_key === PRICE_LOOKUP_KEYS[BillingInterval.Year] ||
    LEGACY_PRO_KEYS.includes(price.lookup_key ?? '')
  if (isYearlyKey) {
    return BillingInterval.Year
  }

  return null
}
