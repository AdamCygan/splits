import { afterEach, describe, expect, it } from 'vitest'
import { outbox } from '#/server/email'
import { serverEnv } from '#/server/env'
import { client, registered, registeredAdmin } from './helpers'
import { PlanCode } from '../../src/features/auth/data/dto'
import { AdminActionKind } from '../../src/features/admin/domain/admin'
import {
  FeedbackStatus,
  FeedbackKind,
} from '../../src/features/feedback/domain/feedback'
import type { IdBody, ActionLogBody } from './bodies'

interface MineReport extends Report {
  note?: unknown
}

interface Report {
  id: string
  kind: string
  message: string
  page: string | null
  status: string
  reply: string | null
}

interface ReportUser {
  email: string
  plan: string
}

interface AdminReport extends Report {
  note: string | null
  userAgent: string | null
  user: ReportUser
}

interface InboxOpenCounts {
  new: number
  inProgress: number
}

interface Inbox {
  items: Array<AdminReport>
  total: number
  open: InboxOpenCounts
}

const report = {
  kind: FeedbackKind.Bug,
  message: 'The timer stops when I switch tabs.',
  page: '/app/tasks?token=secret#top',
  userAgent: 'Mozilla/5.0 (X11; Linux x86_64)',
}

afterEach(() => serverEnv.adminEmails.clear())

describe('feedback from the app', () => {
  it('Should save a report without query strings and show it to its author only', async () => {
    const { apiClient } = await registered()
    const sent = await apiClient.post<Report>('/feedback', report)

    expect(sent.status).toBe(201)
    expect(sent.body).toMatchObject({
      kind: FeedbackKind.Bug,
      page: '/app/tasks',
      status: FeedbackStatus.New,
      reply: null,
    })

    const mine = await apiClient.get<Array<Report>>('/feedback')

    expect(mine.body.map((listedReport) => listedReport.id)).toEqual([
      sent.body.id,
    ])

    const { apiClient: other } = await registered()

    expect((await other.get<Array<Report>>('/feedback')).body).toEqual([])
  })

  it.each<[string, Record<string, unknown>]>([
    ['a too short message', { ...report, message: 'hey' }],
    ['an unknown kind', { ...report, kind: 'rant' }],
  ])('Should reject %s', async (_unused, body) => {
    const { apiClient } = await registered()

    expect((await apiClient.post('/feedback', body)).status).toBe(400)
  })

  it('Should need a signed-in user', async () => {
    expect((await client().post('/feedback', report)).status).toBe(401)
  })

  it('Should e-mail the app owners about a new report', async () => {
    const owner = await registered()

    serverEnv.adminEmails.add(owner.email)
    const { apiClient, email } = await registered()

    await apiClient.post('/feedback', report)
    const mail = [...outbox]
      .reverse()
      .find((sentMail) => sentMail.to === owner.email)

    expect(mail?.subject).toContain('bug')
    expect(mail?.text).toContain(email)
    expect(mail?.text).toContain(report.message)
  })
})

describe('feedback inbox (admin)', () => {
  it('Should list reports, change status and e-mail the reply to the author', async () => {
    const admin = await registeredAdmin()
    const { apiClient, email } = await registered()
    const sent = await apiClient.post<Report>('/feedback', report)

    const inbox = await admin.apiClient.get<Inbox>(
      '/admin/feedback?status=open',
    )
    const row = inbox.body.items.find(
      (adminReport) => adminReport.id === sent.body.id,
    )

    expect(row).toMatchObject({
      user: { email, plan: PlanCode.Free },
      userAgent: report.userAgent,
    })
    expect(inbox.body.open.new).toBeGreaterThan(0)

    const updated = await admin.apiClient.patch<AdminReport>(
      `/admin/feedback/${sent.body.id}`,
      {
        status: 'done',
        reply: 'Fixed in today’s release, thanks!',
        note: 'Visibility change handler',
      },
    )

    expect(updated.body).toMatchObject({
      status: 'done',
      note: expect.any(String),
    })

    const reply = [...outbox]
      .reverse()
      .find((sentMail) => sentMail.to === email)

    expect(reply?.text).toContain('Fixed in today’s release')

    const mine = await apiClient.get<Array<MineReport>>('/feedback')

    expect(mine.body[0]).toMatchObject({
      status: 'done',
      reply: 'Fixed in today’s release, thanks!',
    })
    expect(mine.body[0]).not.toHaveProperty('note')

    const authorId = (await apiClient.get<IdBody>('/account')).body.id
    const log = await admin.apiClient.get<ActionLogBody>(
      `/admin/actions?targetId=${authorId}`,
    )

    expect(log.body.items.map((item) => item.action)).toEqual(
      expect.arrayContaining([
        AdminActionKind.FeedbackUpdated,
        AdminActionKind.FeedbackReplied,
      ]),
    )
  })

  it('Should keep the inbox for admins only', async () => {
    const { apiClient } = await registered()

    expect((await apiClient.get('/admin/feedback')).status).toBe(404)
  })
})
