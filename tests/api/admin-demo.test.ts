import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { database } from '#/server/db/client'
import { refreshTokens, users } from '#/server/db/schema'
import { runMaintenance } from '#/server/maintenance'
import { client, registered, registeredAdmin as admin, sample } from './helpers'
import type { ApiClient, ApiResponse } from './helpers'
import { Role, withRole } from '../../src/shared/domain/roles'
import { AdminActionKind } from '../../src/features/admin/domain/admin'
import { PlanCode } from '../../src/features/auth/data/dto'
import { Locale } from '../../src/i18n/config'
import type {
  CodeBody,
  IdKindBody,
  IdBody,
  PlanBody,
  IdEmailBody,
  ActionLogBody,
} from './bodies'
import { ErrorReason } from '../../src/shared/domain/error-reason'

interface BootUser {
  isDemo: boolean
}

interface BootSettings {
  locale: string
  timezone: string
}

interface BootBody {
  user: BootUser
  settings: BootSettings
  taskTypes: Array<unknown>
  entries: Array<unknown>
  today: string
}

interface TodayBody {
  today: string
}

interface CodeTitleBody {
  code: string
  title: string
}

interface SignupDay {
  day: string
  count: number
}

interface StatsBody {
  users: number
  new7: number
  free: number
  demo: number
  signups: Array<SignupDay>
}

interface AdminLogItem {
  action: string
  detail: string
  targetEmail: string
  adminEmail: string
}

interface AdminLogBody {
  items: Array<AdminLogItem>
}

interface SessionUser {
  id: string
  isDemo: boolean
  plan: string
  roles: number
}

interface Session {
  user: SessionUser
}
interface AdminUser {
  id: string
  email: string
  plan: string
  roles: number
  disabledAt: string | null
  entries: number
  isDemo: boolean
}
interface Page {
  items: Array<AdminUser>
  total: number
  page: number
  pageSize: number
}

interface TestAccount {
  username: string
}

interface LoginProps {
  apiClient: ReturnType<typeof client>
  account: TestAccount
}

const login = (props: LoginProps) => {
  const { apiClient, account } = props

  return apiClient.post<Session>('/auth/login', {
    login: account.username,
    password: 'correct horse 42',
  })
}

describe('demo account', () => {
  it('Should open a ready workspace without signing up', async () => {
    const apiClient = client()
    const response = await apiClient.post<Session>('/auth/demo', {
      locale: Locale.Pl,
      timezone: 'Europe/Warsaw',
    })

    expect(response.status).toBe(201)
    expect(response.body.user).toMatchObject({
      isDemo: true,
      plan: PlanCode.Pro,
      roles: Role.Client,
    })

    const boot = await apiClient.get<BootBody>('/bootstrap')

    expect(boot.status).toBe(200)
    expect(boot.body.settings).toMatchObject({
      locale: Locale.Pl,
      timezone: 'Europe/Warsaw',
    })
    expect(boot.body.taskTypes.length).toBeGreaterThan(3)
    expect(boot.body.today).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    // Dane przykładowe: jest historia do raportów.
    const from = '2020-01-01'
    const range = await apiClient.get<Array<unknown>>(
      `/time-entries?from=${from}&to=${boot.body.today}`,
    )

    expect(range.body.length).toBeGreaterThan(10)
  })

  it.each<[string, (apiClient: ApiClient) => Promise<ApiResponse<CodeBody>>]>([
    [
      'buy Pro',
      (apiClient) =>
        apiClient.post<CodeBody>('/billing/checkout', {
          plan: PlanCode.Pro,
        }),
    ],
    [
      'open the billing portal',
      (apiClient) => apiClient.post<CodeBody>('/billing/portal'),
    ],
    [
      'change the profile',
      (apiClient) =>
        apiClient.put<CodeBody>('/account/profile', {
          displayName: 'X',
          email: 'x@example.com',
        }),
    ],
    [
      'change the password',
      (apiClient) =>
        apiClient.post<CodeBody>('/account/password', {
          currentPassword: '',
          newPassword: 'new password 42',
        }),
    ],
  ])('Should not let a demo account %s', async (_action, request) => {
    const apiClient = client()

    await apiClient.post('/auth/demo', {})
    const response = await request(apiClient)

    expect(response.status).toBe(403)
    expect(response.body.code).toBe(ErrorReason.DemoRestricted)
  })

  it('Should let a demo account log time as usual', async () => {
    const apiClient = client()

    await apiClient.post('/auth/demo', {})
    const types = await apiClient.get<Array<IdKindBody>>('/task-types')
    const meeting = types.body.find((taskType) => taskType.kind === 'meeting')!
    const boot = await apiClient.get<TodayBody>('/bootstrap')
    const created = await apiClient.post('/time-entries', {
      taskTypeId: meeting.id,
      projectId: null,
      title: 'Demo standup',
      link: null,
      storyPoints: null,
      workDate: boot.body.today,
      startTime: null,
      endTime: null,
      durationMinutes: 15,
      note: null,
      running: false,
    })

    expect(created.status).toBe(201)
  })

  it('Should be removed after 24 hours together with its data', async () => {
    const apiClient = client()
    const response = await apiClient.post<Session>('/auth/demo', {})
    const id = response.body.user.id

    expect((await runMaintenance()).demoAccounts).toBe(0)
    await database
      .update(users)
      .set({ createdAt: new Date(Date.now() - 25 * 3_600_000) })
      .where(eq(users.id, id))
    expect((await runMaintenance()).demoAccounts).toBeGreaterThanOrEqual(1)
    expect((await apiClient.get('/account')).status).toBe(401)
  })
})

describe('maintenance', () => {
  it('Should delete expired and long-revoked refresh tokens and keep live ones', async () => {
    const { apiClient } = await registered()
    const me = await apiClient.get<IdBody>('/account')
    const day = 86_400_000

    await database.insert(refreshTokens).values([
      {
        userId: me.body.id,
        familyId: crypto.randomUUID(),
        tokenHash: `expired-${me.body.id}`,
        expiresAt: new Date(Date.now() - 1000),
      },
      {
        userId: me.body.id,
        familyId: crypto.randomUUID(),
        tokenHash: `revoked-${me.body.id}`,
        expiresAt: new Date(Date.now() + day),
        revokedAt: new Date(Date.now() - 2 * day),
      },
      {
        userId: me.body.id,
        familyId: crypto.randomUUID(),
        tokenHash: `fresh-${me.body.id}`,
        expiresAt: new Date(Date.now() + day),
        revokedAt: new Date(),
      },
    ])
    expect((await runMaintenance()).refreshTokens).toBeGreaterThanOrEqual(2)
    const left = await database
      .select({ hash: refreshTokens.tokenHash })
      .from(refreshTokens)
      .where(eq(refreshTokens.userId, me.body.id))
    const hashes = left.map((row) => row.hash)

    expect(hashes).toContain(`fresh-${me.body.id}`)
    expect(hashes).not.toContain(`expired-${me.body.id}`)
    expect(hashes).not.toContain(`revoked-${me.body.id}`)
    // Bieżąca sesja nadal się odświeża.
    expect((await apiClient.post('/auth/refresh')).status).toBe(200)
  })
})

describe('admin panel API', () => {
  it.each(['/admin/stats', '/admin/users', '/admin/actions'])(
    'Should hide %s from regular users behind the same 404 as a made-up path',
    async (path) => {
      const { apiClient } = await registered()
      const response = await apiClient.get<CodeTitleBody>(path)
      const madeUp = await apiClient.get<CodeTitleBody>('/no-such-thing/users')

      expect(response.status).toBe(404)
      expect([response.body.code, response.body.title]).toEqual([
        madeUp.body.code,
        madeUp.body.title,
      ])
    },
  )

  it('Should answer guests the same way for real and made-up paths', async () => {
    const guest = client()
    const answers = await Promise.all(
      [
        '/admin/users',
        '/time-entries',
        '/no-such-thing',
        '/wp-admin/setup',
      ].map(async (path) => {
        const response = await guest.get<CodeBody>(path)

        return [response.status, response.body.code]
      }),
    )

    expect(new Set(answers.map((answer) => answer.join()))).toEqual(
      new Set(['401,auth.no_session']),
    )
  })

  it('Should list and search users with entry counts, hiding demo accounts by default', async () => {
    const boss = await admin()
    const apiClient = boss.apiClient
    const other = await registered()

    await sample()
    await client().post('/auth/demo', {})

    const all = await apiClient.get<Page>('/admin/users')

    expect(all.status).toBe(200)
    expect(all.body.items.every((adminUser) => !adminUser.isDemo)).toBe(true)
    expect(all.body.total).toBeGreaterThanOrEqual(3)

    const found = await apiClient.get<Page>(
      `/admin/users?q=${encodeURIComponent(other.email.toUpperCase())}`,
    )

    expect(found.body.items.map((adminUser) => adminUser.email)).toEqual([
      other.email,
    ])
    expect(found.body.items[0]).toMatchObject({
      plan: PlanCode.Free,
      roles: Role.Client,
      entries: 0,
      disabledAt: null,
    })

    const samples = await apiClient.get<Page>('/admin/users?q=sample-')

    expect(samples.body.items[0]!.entries).toBeGreaterThan(10)

    const demos = await apiClient.get<Page>('/admin/users?status=demo')

    expect(demos.body.items.length).toBeGreaterThanOrEqual(1)
    expect(demos.body.items.every((adminUser) => adminUser.isDemo)).toBe(true)

    // „%” w wyszukiwaniu to zwykły znak, nie wzorzec dopasowujący wszystko.
    expect(
      (await apiClient.get<Page>('/admin/users?q=%25%25')).body.total,
    ).toBe(0)

    const stats = await apiClient.get<StatsBody>('/admin/stats')

    expect(stats.body.users).toBeGreaterThanOrEqual(3)
    expect(stats.body.new7).toBeGreaterThanOrEqual(3)
    expect(stats.body.new7).toBeLessThanOrEqual(stats.body.users)
    expect(stats.body.demo).toBeGreaterThanOrEqual(1)
    expect(stats.body.signups.at(-1)!.count).toBeGreaterThanOrEqual(3)
  })

  it('Should change a plan and write it to the audit log', async () => {
    const boss = await admin()
    const other = await registered()
    const id = (await other.apiClient.get<IdBody>('/account')).body.id

    const response = await boss.apiClient.patch<AdminUser>(
      `/admin/users/${id}`,
      {
        plan: PlanCode.Lifetime,
      },
    )

    expect(response.status).toBe(200)
    expect(response.body.plan).toBe(PlanCode.Lifetime)
    expect((await other.apiClient.get<PlanBody>('/account')).body.plan).toBe(
      PlanCode.Lifetime,
    )

    const log = await boss.apiClient.get<AdminLogBody>(
      `/admin/actions?targetId=${id}`,
    )

    expect(log.body.items[0]).toMatchObject({
      action: AdminActionKind.PlanChanged,
      detail: 'free → lifetime',
      targetEmail: other.email,
      adminEmail: boss.email,
    })
    expect(
      (await boss.apiClient.patch(`/admin/users/${id}`, { plan: 'gold' }))
        .status,
    ).toBe(400)
    expect((await boss.apiClient.patch(`/admin/users/${id}`, {})).status).toBe(
      400,
    )
    expect(
      (
        await boss.apiClient.patch('/admin/users/not-a-uuid', {
          plan: PlanCode.Pro,
        })
      ).status,
    ).toBe(404)
  })

  it('Should block a user at once and let them back in after unblocking', async () => {
    const boss = await admin()
    const other = await registered()
    const id = (await other.apiClient.get<IdBody>('/account')).body.id

    expect(
      (
        await boss.apiClient.patch<AdminUser>(`/admin/users/${id}`, {
          disabled: true,
        })
      ).body.disabledAt,
    ).not.toBeNull()
    // Ważny jeszcze access token już nie działa, sesji nie da się odświeżyć, logowanie jest odrzucane.
    expect((await other.apiClient.get('/account')).status).toBe(401)
    expect((await other.apiClient.post('/auth/refresh')).status).toBe(401)
    const again = await login({ apiClient: client(), account: other })

    expect(again.status).toBe(403)
    expect((again.body as unknown as CodeBody).code).toBe(
      ErrorReason.AuthAccountDisabled,
    )
    // Złe hasło do zablokowanego konta wygląda jak każde inne złe hasło.
    const wrong = await client().post<CodeBody>('/auth/login', {
      login: other.username,
      password: 'wrong password 1',
    })

    expect(wrong.body.code).toBe(ErrorReason.AuthInvalidCredentials)

    await boss.apiClient.patch(`/admin/users/${id}`, { disabled: false })
    const back = client()

    expect((await login({ apiClient: back, account: other })).status).toBe(200)
    expect((await back.get('/account')).status).toBe(200)
  })

  it('Should protect the admin from locking themselves out', async () => {
    const boss = await admin()
    const id = (await boss.apiClient.get<IdBody>('/account')).body.id
    const refused = await Promise.all(
      [{ roles: Role.Client }, { disabled: true }].map((change) =>
        boss.apiClient.patch<CodeBody>(`/admin/users/${id}`, change),
      ),
    )

    expect(
      refused.map((response) => [response.status, response.body.code]),
    ).toEqual([
      [400, ErrorReason.AdminSelf],
      [400, ErrorReason.AdminSelf],
    ])
    expect(
      (await boss.apiClient.del<CodeBody>(`/admin/users/${id}`)).body.code,
    ).toBe(ErrorReason.AdminSelf)
  })

  it.each([0, 2, 8, 1.5])(
    'Should reject a roles value outside the known flags (%s)',
    async (roles) => {
      const boss = await admin()
      const other = await registered()
      const id = (await other.apiClient.get<IdBody>('/account')).body.id

      expect(
        (await boss.apiClient.patch(`/admin/users/${id}`, { roles })).status,
      ).toBe(400)
    },
  )

  it('Should grant and remove the admin role with immediate effect', async () => {
    const boss = await admin()
    const other = await registered()
    const id = (await other.apiClient.get<IdBody>('/account')).body.id

    await boss.apiClient.patch(`/admin/users/${id}`, {
      roles: withRole({ roles: Role.Client, role: Role.Admin, enabled: true }),
    })
    expect((await other.apiClient.get('/admin/stats')).status).toBe(200)
    await boss.apiClient.patch(`/admin/users/${id}`, { roles: Role.Client })
    expect((await other.apiClient.get('/admin/stats')).status).toBe(404)
  })

  it('Should log a user out everywhere and delete an account with its data', async () => {
    const boss = await admin()
    const victim = await sample()
    const { id, email } = (await victim.get<IdEmailBody>('/account')).body

    expect(
      (await boss.apiClient.post(`/admin/users/${id}/revoke-sessions`)).status,
    ).toBe(204)
    expect((await victim.post('/auth/refresh')).status).toBe(401)

    const wrong = await boss.apiClient.del<CodeBody>(`/admin/users/${id}`, {
      confirmEmail: 'someone@example.com',
    })

    expect([wrong.status, wrong.body.code]).toEqual([
      400,
      ErrorReason.AdminConfirmEmail,
    ])
    expect(
      (
        await boss.apiClient.del(`/admin/users/${id}`, {
          confirmEmail: email.toUpperCase(),
        })
      ).status,
    ).toBe(204)
    expect((await boss.apiClient.get(`/admin/users/${id}`)).status).toBe(404)
    expect((await victim.get('/account')).status).toBe(401)
    const log = await boss.apiClient.get<ActionLogBody>(
      `/admin/actions?targetId=${id}`,
    )

    expect(log.body.items.map((item) => item.action)).toEqual([
      'user.deleted',
      'sessions.revoked',
    ])
  })
})

describe('account data export', () => {
  it('Should return every part of the workspace without secrets', async () => {
    const sampleUser = await sample()
    const response =
      await sampleUser.get<Record<string, unknown>>('/account/export')

    expect(response.status).toBe(200)
    expect(response.headers.get('content-disposition')).toMatch(
      /attachment; filename="timeblame-export-\d{4}-\d{2}-\d{2}\.json"/,
    )
    expect(response.body).toMatchObject({ format: 'splits-export', version: 2 })
    expect(
      (response.body.timeEntries as Array<unknown>).length,
    ).toBeGreaterThan(10)
    expect((response.body.taskTypes as Array<unknown>).length).toBeGreaterThan(
      3,
    )
    expect(JSON.stringify(response.body)).not.toMatch(
      /passwordHash|password_hash|tokenHash|stripeCustomerId|userId/,
    )
  })
})
