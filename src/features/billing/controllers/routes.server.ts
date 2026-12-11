import {
  handleStripeEvent,
  getBillingStatus,
  getInvoices,
  openCheckout,
  syncCheckout,
  openPortal,
  checkoutInput,
  syncInput,
} from '../data/server/repository.server'
import { serverEnv } from '#/server/env'
import { stripe } from '../data/server/stripe.server'
import type Stripe from 'stripe'
import { Hono } from 'hono'
import type { AppEnv } from '#/server/http/context'
import { ApiError } from '#/server/http/errors'
import { body } from '#/server/http/inputs'
import { currentUser } from '#/features/account/data/server/repository.server'
import { ErrorCode } from '#/shared/domain/error-code'
import { ErrorReason } from '#/shared/domain/error-reason'

export const billingRoutes = new Hono<AppEnv>()
  /** Stan planu i subskrypcji do strony „Plan” i koszyka. */
  .get('/', async (context) => {
    const user = await currentUser({ userId: context.get('userId') })

    return context.json(await getBillingStatus({ user }))
  })

  /** Faktury i paragony ze Stripe (ostatnie 24), z linkami do PDF i strony płatności. */
  .get('/invoices', async (context) => {
    const user = await currentUser({ userId: context.get('userId') })

    return context.json(await getInvoices({ user }))
  })

  /** Koszyk → Stripe Checkout: subskrypcja Pro płatna z góry za miesiąc albo za rok. */
  .post('/checkout', async (context) => {
    const user = await currentUser({ userId: context.get('userId') })
    // Płatność tylko z potwierdzonym adresem: na niego idą faktury i e-maile o odnowieniu.
    const needsVerifiedEmail = !user.emailVerifiedAt && !user.isDemo
    if (needsVerifiedEmail) {
      throw new ApiError(ErrorReason.AuthEmailUnverified, ErrorCode.Forbidden)
    }

    const { plan, interval } = await body({ context, schema: checkoutInput })

    return context.json(await openCheckout({ user, plan, interval }))
  })

  /**
   * Po powrocie z płatności: synchronizacja od razu (webhook bywa o kilka sekund wolniejszy).
   * Sesja musi należeć do zalogowanego użytkownika.
   */
  .post('/sync', async (context) => {
    const userId = context.get('userId')
    const { sessionId } = await body({ context, schema: syncInput })

    return context.json(await syncCheckout({ userId, sessionId }))
  })

  /** Stripe Customer Portal: faktury, karta, anulowanie na koniec okresu. */
  .post('/portal', async (context) => {
    const user = await currentUser({ userId: context.get('userId') })

    return context.json(await openPortal({ user }))
  })

/**
 * Webhook Stripe (bez logowania, z podpisem). Każde zdarzenie obsługujemy raz (tabela stripe_events),
 * a subskrypcję zawsze pobieramy świeżą ze Stripe, więc kolejność zdarzeń nie ma znaczenia.
 */
export const stripeWebhookRoutes = new Hono<AppEnv>().post(
  '/webhook',
  async (context) => {
    const secret = serverEnv.stripe?.webhookSecret
    const signature = context.req.header('stripe-signature')
    const isUnsigned = !secret || !signature
    if (isUnsigned) {
      throw new ApiError(ErrorReason.ValidationInvalid, ErrorCode.Validation)
    }

    const payload = await context.req.text()
    let event: Stripe.Event

    try {
      event = await stripe().webhooks.constructEventAsync(
        payload,
        signature,
        secret,
      )
    } catch {
      throw new ApiError(ErrorReason.ValidationInvalid, ErrorCode.Validation)
    }

    const handled = await handleStripeEvent({ event })

    const jsonObject = handled
      ? { received: true }
      : { received: true, duplicate: true }

    return context.json(jsonObject)
  },
)
