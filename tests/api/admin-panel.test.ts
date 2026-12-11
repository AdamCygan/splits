import { eq } from 'drizzle-orm'
import { todayIn } from '../../src/shared/domain/dates'
import { afterEach, describe, expect, it } from 'vitest'
import type Stripe from 'stripe'
import {
  encryptSecret,
  newTotpSecret,
} from '../../src/features/auth/data/server/totp.server'
import { setStripeClient } from '../../src/features/billing/data/server/stripe.server'
import { database } from '#/server/db/client'
import { payments, subscriptions, users } from '#/server/db/schema'
import { outbox } from '#/server/email'
import { serverEnv } from '#/server/env'
import { client, registered, registeredAdmin } from './helpers'
import type { ApiClient } from './helpers'
import { Locale } from '../../src/i18n/config'
import { PlanCode } from '../../src/features/auth/data/dto'
import { AdminActionKind } from '../../src/features/admin/domain/admin'
import type { IdBody, IdKindBody, CodeBody } from './bodies'
import { ErrorReason } from '../../src/shared/domain/error-reason'
import { SubscriptionStatus } from '../../src/features/billing/domain/stripe-statuses'

interface PendingEmailBody {
  pendingEmail: string | null
}

interface RevenueRow {
  currency: string
  last30: number
  last365: number
  refunded365: number
}

interface StatsBody {
  revenue: Array<RevenueRow>
  active7: number
  active30: number
}

interface Active7Body {
  active7: number
}

interface EnvironmentFlags {
  adminRequire2fa: boolean
}

interface Row {
  id: string
  email: string
  entries: number
  displayName: string
  twoFactor: boolean
  emailVerified: boolean
}
interface Page {
  items: Array<Row>
  total: number
}
interface Action {
  action: string
  detail: string | null
  targetEmail: string | null
  adminEmail: string
}
interface ActionPage {
  items: Array<Action>
  total: number
  pageSize: number
}
interface DetailSecurity {
  emailVerified: boolean
  pendingEmail: string | null
  twoFactor: boolean
}

interface DetailSession {
  id: string
  userAgent: string | null
}

interface DetailBilling {
  enabled: boolean
  stripeCustomerId: string | null
}

interface Detail extends Row {
  security: DetailSecurity
  sessions: Array<DetailSession>
  billing: DetailBilling
}

const DAY = 86_400_000

interface IdOfProps {
  apiClient: ApiClient
}

const idOf = async (props: IdOfProps) => {
  const { apiClient } = props

  return (await apiClient.get<IdBody>('/account')).body.id
}

interface TurnOnTwoFactorProps {
  userId: string
}

/** Włącza 2FA bezpośrednio w bazie (ekran włączania nie jest tematem tych testów). */
const turnOnTwoFactor = (props: TurnOnTwoFactorProps) => {
  const { userId } = props

  return database
    .update(users)
    .set({
      totpSecret: encryptSecret({ secret: newTotpSecret() }),
      totpEnabledAt: new Date(),
      recoveryCodes: [],
    })
    .where(eq(users.id, userId))
}

interface SubscribeProps {
  userId: string
  status: SubscriptionStatus
}

const subscribe = (props: SubscribeProps) => {
  const { userId, status } = props

  return database.insert(subscriptions).values({
    id: `sub_admin_${userId}`,
    userId,
    stripeCustomerId: `cus_admin_${userId}`,
    status,
    plan: PlanCode.Pro,
    priceId: 'price_test',
  })
}

interface MakeOldProps {
  userId: string
}

const makeOld = (props: MakeOldProps) => {
  const { userId } = props

  return database
    .update(users)
    .set({ createdAt: new Date(Date.now() - 60 * DAY) })
    .where(eq(users.id, userId))
}

interface LogTimeProps {
  apiClient: ApiClient
}

/** Jeden wpis czasu dodany teraz (aktywność konta). */
async function logTime(props: LogTimeProps) {
  const { apiClient } = props

  const types = await apiClient.get<Array<IdKindBody>>('/task-types')
  const meeting = types.body.find((taskType) => taskType.kind === 'meeting')!

  await apiClient.post('/time-entries', {
    taskTypeId: meeting.id,
    projectId: null,
    title: 'Stand-up',
    link: null,
    storyPoints: null,
    workDate: todayIn({ timeZone: 'Europe/Warsaw' }),
    startTime: null,
    endTime: null,
    durationMinutes: 15,
    note: null,
    running: false,
  })
}

interface FilterCase {
  /** Przygotowuje konto pasujące do filtra (`match`) i niepasujące (`other`). */
  prepare: (match: ApiClient, other: ApiClient) => Promise<void>
  verifyMatch?: boolean
}

interface EmailsProps {
  email: string
}

describe('admin user list', () => {
  it.each<[string, string, FilterCase]>([
    [
      'an unconfirmed email',
      'email=unverified',
      { prepare: async () => undefined, verifyMatch: false },
    ],
    [
      'two-step login turned on',
      'twoFactor=on',
      {
        prepare: async (match) =>
          void (await turnOnTwoFactor({
            userId: await idOf({ apiClient: match }),
          })),
      },
    ],
    [
      'two-step login turned off',
      'twoFactor=off',
      {
        prepare: async (_unused, other) =>
          void (await turnOnTwoFactor({
            userId: await idOf({ apiClient: other }),
          })),
      },
    ],
    [
      'a payment problem',
      'payment=problem',
      {
        prepare: async (match, other) => {
          await subscribe({
            userId: await idOf({ apiClient: match }),
            status: SubscriptionStatus.PastDue,
          })
          await subscribe({
            userId: await idOf({ apiClient: other }),
            status: SubscriptionStatus.Active,
          })
        },
      },
    ],
    [
      'no new entries for 30 days',
      'inactiveDays=30',
      {
        prepare: async (match, other) => {
          await makeOld({ userId: await idOf({ apiClient: match }) })
          await makeOld({ userId: await idOf({ apiClient: other }) })
          await logTime({ apiClient: other })
        },
      },
    ],
  ])('Should find accounts with %s (%s)', async (_case, query, setup) => {
    const boss = await registeredAdmin()
    const match = await registered({
      locale: Locale.En,
      verify: setup.verifyMatch ?? true,
    })
    const other = await registered()

    await setup.prepare(match.apiClient, other.apiClient)

    const emails = async (props: EmailsProps) => {
      const { email } = props

      return (
        await boss.apiClient.get<Page>(
          `/admin/users?${query}&q=${encodeURIComponent(email)}`,
        )
      ).body.items.map((row) => row.email)
    }

    expect(await emails({ email: match.email })).toEqual([match.email])
    expect(await emails({ email: other.email })).toEqual([])
  })

  it.each<[string, string, (rows: Array<Row>) => Array<string | number>]>([
    [
      'entries, most first',
      'sort=entries&dir=desc',
      (rows) => rows.map((row) => row.entries),
    ],
    [
      'entries, fewest first',
      'sort=entries&dir=asc',
      (rows) => rows.map((row) => row.entries),
    ],
    [
      'name, A to Z',
      'sort=name&dir=asc',
      (rows) => rows.map((row) => row.displayName.toLowerCase()),
    ],
  ])('Should sort users by %s', async (_case, query, key) => {
    const boss = await registeredAdmin()
    const values = key(
      (await boss.apiClient.get<Page>(`/admin/users?${query}`)).body.items,
    )
    const sorted = [...values].sort((left, right) => {
      const isLeftNumberAndRightNumber =
        typeof left === 'number' && typeof right === 'number'

      const leftValue = isLeftNumberAndRightNumber
        ? left - right
        : String(left).localeCompare(String(right))

      return leftValue
    })

    const isDescInQuery = query.includes('desc')

    const expected = isDescInQuery ? sorted.reverse() : sorted

    expect(values).toEqual(expected)
  })

  it('Should export every matching account and write the export to the log', async () => {
    const boss = await registeredAdmin()
    const other = await registered()
    const exported = await boss.apiClient.get<Array<Row>>(
      `/admin/users/export?q=${encodeURIComponent(other.email)}`,
    )

    expect(exported.body.map((row) => row.email)).toEqual([other.email])
    const log = await boss.apiClient.get<ActionPage>(
      `/admin/actions?action=users.exported&admin=${encodeURIComponent(boss.email)}`,
    )

    expect(log.body.items[0]).toMatchObject({
      action: AdminActionKind.UsersExported,
      targetEmail: null,
      detail: `1; q=${other.email}, sort=created`,
    })
  })
})

describe('admin account page', () => {
  it('Should show security, signed-in devices and payments of the account', async () => {
    const boss = await registeredAdmin()
    const other = await registered({ locale: Locale.En, verify: false })
    const response = await boss.apiClient.get<Detail>(
      `/admin/users/${await idOf({ apiClient: other.apiClient })}`,
    )

    expect(response.body).toMatchObject({
      email: other.email,
      emailVerified: false,
      twoFactor: false,
      security: { emailVerified: false, pendingEmail: null, twoFactor: false },
      billing: { enabled: true, stripeCustomerId: null },
    })
    expect(response.body.sessions).toHaveLength(1)
  })

  it('Should send a new confirmation link only to an unconfirmed address', async () => {
    const boss = await registeredAdmin()
    const other = await registered({ locale: Locale.En, verify: false })
    const id = await idOf({ apiClient: other.apiClient })
    const before = outbox.filter((email) => email.to === other.email).length

    expect(
      (await boss.apiClient.post(`/admin/users/${id}/email/verify`)).status,
    ).toBe(204)
    expect(outbox.filter((email) => email.to === other.email)).toHaveLength(
      before + 1,
    )

    const verified = await registered()
    const again = await boss.apiClient.post<CodeBody>(
      `/admin/users/${await idOf({ apiClient: verified.apiClient })}/email/verify`,
    )

    expect([again.status, again.body.code]).toEqual([
      409,
      ErrorReason.AuthAlreadyVerified,
    ])
  })

  it('Should cancel a pending email change and log the address', async () => {
    const boss = await registeredAdmin()
    const other = await registered()
    const id = await idOf({ apiClient: other.apiClient })
    const next = `next-${other.email}`

    await other.apiClient.post('/account/email', {
      email: next,
      password: 'correct horse 42',
    })
    expect(
      (await boss.apiClient.del(`/admin/users/${id}/email/pending`)).status,
    ).toBe(204)
    expect(
      (await other.apiClient.get<PendingEmailBody>('/account/security')).body
        .pendingEmail,
    ).toBeNull()
    expect(
      (await boss.apiClient.del(`/admin/users/${id}/email/pending`)).status,
    ).toBe(404)
    const log = await boss.apiClient.get<ActionPage>(
      `/admin/actions?targetId=${id}`,
    )

    expect(log.body.items[0]).toMatchObject({
      action: AdminActionKind.EmailChangeCanceled,
      detail: next,
    })
  })

  it('Should log out one device and keep the others signed in', async () => {
    const boss = await registeredAdmin()
    const other = await registered()
    const id = await idOf({ apiClient: other.apiClient })
    const laptop = client()

    await laptop.post('/auth/login', {
      login: other.username,
      password: 'correct horse 42',
    })
    const before = await boss.apiClient.get<Detail>(`/admin/users/${id}`)
    // Najnowsza sesja jest pierwsza: to ta z drugiego logowania.
    const newest = before.body.sessions[0]!

    expect(
      (await boss.apiClient.del(`/admin/users/${id}/sessions/${newest.id}`))
        .status,
    ).toBe(204)
    const [laptopRefresh, firstRefresh] = await Promise.all([
      laptop.post('/auth/refresh'),
      other.apiClient.post('/auth/refresh'),
    ])

    expect([laptopRefresh.status, firstRefresh.status]).toEqual([401, 200])
    expect(
      (await boss.apiClient.del(`/admin/users/${id}/sessions/${newest.id}`))
        .status,
    ).toBe(404)
  })

  it('Should turn off two-step login only with a reason, log out everywhere and email the owner', async () => {
    const boss = await registeredAdmin()
    const other = await registered()
    const id = await idOf({ apiClient: other.apiClient })

    await turnOnTwoFactor({ userId: id })
    const short = await boss.apiClient.post(`/admin/users/${id}/2fa/disable`, {
      reason: 'ok',
    })

    expect(short.status).toBe(400)
    const reason = 'Replied from the account email with the last invoice number'

    expect(
      (await boss.apiClient.post(`/admin/users/${id}/2fa/disable`, { reason }))
        .status,
    ).toBe(204)
    const detail = await boss.apiClient.get<Detail>(`/admin/users/${id}`)

    expect(detail.body.security.twoFactor).toBe(false)
    expect(detail.body.sessions).toEqual([])
    expect(
      outbox.filter((email) => email.to === other.email).at(-1)?.subject,
    ).toBe('Two-step login was turned off')
    const log = await boss.apiClient.get<ActionPage>(
      `/admin/actions?targetId=${id}`,
    )

    expect(log.body.items[0]).toMatchObject({
      action: AdminActionKind.TwoFactorDisabled,
      detail: reason,
    })
  })

  it('Should not let an admin turn off their own two-step login here', async () => {
    const boss = await registeredAdmin()
    const id = await idOf({ apiClient: boss.apiClient })

    await turnOnTwoFactor({ userId: id })
    const response = await boss.apiClient.post<CodeBody>(
      `/admin/users/${id}/2fa/disable`,
      { reason: 'Lost my phone, honestly' },
    )

    expect([response.status, response.body.code]).toEqual([
      400,
      ErrorReason.AdminSelf,
    ])
  })

  it('Should log a look at the invoices of a Stripe customer', async () => {
    const boss = await registeredAdmin()
    const other = await registered()
    const id = await idOf({ apiClient: other.apiClient })

    await database
      .update(users)
      .set({ stripeCustomerId: `cus_invoices_${id}` })
      .where(eq(users.id, id))
    // Klient Stripe bez sieci: lista faktur tego klienta jest pusta.
    setStripeClient({
      fake: {
        invoices: { list: async () => ({ data: [] }) },
      } as unknown as Stripe,
    })
    const invoices = await boss.apiClient.get(`/admin/users/${id}/invoices`)

    expect([invoices.status, invoices.body]).toEqual([200, []])
    const log = await boss.apiClient.get<ActionPage>(
      `/admin/actions?targetId=${id}`,
    )

    expect(log.body.items.map((action) => action.action)).toEqual([
      'invoices.viewed',
    ])
  })
})

describe('admin activity log', () => {
  it('Should filter by action and account and page through the results', async () => {
    const boss = await registeredAdmin()
    const other = await registered()
    const id = await idOf({ apiClient: other.apiClient })

    await boss.apiClient.patch(`/admin/users/${id}`, {
      plan: PlanCode.Lifetime,
    })
    await boss.apiClient.patch(`/admin/users/${id}`, { disabled: true })
    const response = await boss.apiClient.get<ActionPage>(
      `/admin/actions?action=user.blocked&target=${encodeURIComponent(other.email)}`,
    )

    expect(response.body).toMatchObject({ total: 1, pageSize: 25 })
    expect(response.body.items[0]).toMatchObject({
      action: AdminActionKind.UserBlocked,
      targetEmail: other.email,
      adminEmail: boss.email,
    })
    expect(
      (await boss.apiClient.get('/admin/actions?action=nope')).status,
    ).toBe(400)
  })
})

interface PaidProps {
  days: number
  amountRefunded: number
}

describe('admin numbers', () => {
  it('Should count revenue from payments minus refunds, per currency', async () => {
    const boss = await registeredAdmin()

    const paid = (props: PaidProps) => {
      const { days, amountRefunded } = props

      const idValue = `ch_xts_${days}_${Date.now()}`
      const paidAt = new Date(Date.now() - days * DAY)

      return {
        id: idValue,
        amount: 4900,
        amountRefunded,
        // XTS: kod waluty zarezerwowany na testy, więc inne testy go nie dotykają.
        currency: 'xts',
        paidAt,
      }
    }

    await database
      .insert(payments)
      .values([
        paid({ days: 10, amountRefunded: 0 }),
        paid({ days: 100, amountRefunded: 1000 }),
        paid({ days: 400, amountRefunded: 0 }),
      ])
    const stats = await boss.apiClient.get<StatsBody>('/admin/stats')

    expect(
      stats.body.revenue.find((revenue) => revenue.currency === 'xts'),
    ).toEqual({
      currency: 'xts',
      last30: 4900,
      last365: 8800,
      refunded365: 1000,
    })
    expect(stats.body.active7).toBeLessThanOrEqual(stats.body.active30)
  })

  it('Should count an account as active only after it logs time', async () => {
    const boss = await registeredAdmin()
    const before = (await boss.apiClient.get<Active7Body>('/admin/stats')).body
    const worker = await registered()

    // Samo logowanie (rejestracja) nie robi z konta aktywnego.
    await registered()
    await logTime({ apiClient: worker.apiClient })
    const after = (await boss.apiClient.get<Active7Body>('/admin/stats')).body

    expect(after.active7 - before.active7).toBe(1)
  })
})

describe('two-step login required for admins', () => {
  const environment = serverEnv as EnvironmentFlags

  afterEach(() => {
    environment.adminRequire2fa = false
  })

  it('Should close the panel to admins without two-step login while it is required', async () => {
    const boss = await registeredAdmin()

    environment.adminRequire2fa = true
    const closed = await boss.apiClient.get<CodeBody>('/admin/stats')

    expect([closed.status, closed.body.code]).toEqual([
      403,
      ErrorReason.AdminTwoFactorRequired,
    ])
    await turnOnTwoFactor({ userId: await idOf({ apiClient: boss.apiClient }) })
    expect((await boss.apiClient.get('/admin/stats')).status).toBe(200)
  })
})
