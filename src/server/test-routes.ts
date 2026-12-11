import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import {
  encryptSecret,
  newTotpSecret,
} from '#/features/auth/data/server/totp.server'
import { database } from './db/client'
import { subscriptions, users } from './db/schema'
import { outbox } from './email'
import type { AppEnv } from './http/context'
import { body, timezone } from './http/inputs'
import {
  requestMeta,
  respondWithSession,
} from '#/features/auth/controllers/http.server'
import {
  createAccount,
  openSession,
} from '#/features/auth/data/server/repository.server'
import { Role, withRole } from '#/shared/domain/roles'
import { PlanCode } from '#/features/auth/data/dto'
import { Locale } from '#/i18n/config'
import { SubscriptionStatus } from '#/features/billing/domain/stripe-statuses'

const sampleInput = z.object({
  locale: z.enum(Locale).default(Locale.En),
  timezone: timezone.optional(),
  /** Domyślnie potwierdzony adres, jak u większości użytkowników. */
  emailVerified: z.boolean().default(true),
  /** Subskrypcja Pro w danym stanie Stripe (np. past_due = nieudana płatność). */
  subscription: z.enum(SubscriptionStatus).optional(),
  /** Rola dodana do roli klienta, np. Role.Admin dla panelu admina w testach e2e. */
  role: z.enum(Role).default(Role.Client),
  /** Włączone logowanie dwuetapowe (bez ekranu włączania). */
  twoFactor: z.boolean().default(false),
})

/**
 * Trasy tylko dla testów e2e (montowane przy ENABLE_TEST_ROUTES=1 poza produkcją):
 * konto z przykładowymi danymi i podgląd e-maili, które wysłałby serwer.
 */
interface RolesForProps {
  role: Role
}

/** Rola z danych testu → suma flag ról zapisywana w bazie (każde konto jest też klientem). */
const rolesFor = (props: RolesForProps) => {
  const { role } = props

  return withRole({ roles: Role.Client, role, enabled: true })
}

export const testRoutes = new Hono<AppEnv>()
  .post('/sample-account', async (context) => {
    const input = await body({ context, schema: sampleInput })
    const id = randomUUID().slice(0, 8)
    const session = await database.transaction(async (transaction) => {
      const isPl = input.locale === Locale.Pl

      const displayName = isPl ? 'Konto testowe' : 'Sample account'

      const user = await createAccount({
        transaction,
        input: {
          username: `sample-${id}`,
          email: `sample-${id}@example.com`,
          displayName,
          passwordHash: null,
          emailVerified: input.emailVerified,
          locale: input.locale,
          timezone: input.timezone ?? 'UTC',
          withSamples: true,
        },
      })
      const needsTwoFactor = input.role === Role.Admin || input.twoFactor
      if (needsTwoFactor) {
        const optionalTotpSecretFields = input.twoFactor
          ? {
              totpSecret: encryptSecret({ secret: newTotpSecret() }),
              totpEnabledAt: new Date(),
              recoveryCodes: [],
            }
          : {}

        await transaction
          .update(users)
          .set({
            roles: rolesFor({ role: input.role }),
            ...optionalTotpSecretFields,
          })
          .where(eq(users.id, user.id))
      }

      if (input.subscription) {
        await transaction
          .update(users)
          .set({ plan: PlanCode.Pro })
          .where(eq(users.id, user.id))
        await transaction.insert(subscriptions).values({
          id: `sub_test_${id}`,
          userId: user.id,
          stripeCustomerId: `cus_test_${id}`,
          status: input.subscription,
          plan: PlanCode.Pro,
          priceId: 'price_test',
          currentPeriodEnd: new Date(Date.now() + 30 * 86_400_000),
        })
      }

      const plan = input.subscription ? PlanCode.Pro : user.plan

      return openSession({
        transaction,
        account: {
          ...user,
          roles: rolesFor({ role: input.role }),
          plan,
        },
        meta: requestMeta({ context }),
      })
    })

    return context.json(respondWithSession({ context, opened: session }), 201)
  })

  /** E-maile wysłane na adres (od najstarszego): test „klika” link albo przepisuje kod. */
  .get('/outbox', (context) => {
    const to = context.req.query('to') ?? ''

    return context.json(
      outbox
        .filter((email) => email.to.toLowerCase() === to.toLowerCase())
        .map(({ subject, text }) => ({ subject, text })),
    )
  })
