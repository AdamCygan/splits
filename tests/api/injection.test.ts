import { describe, expect, it } from 'vitest'
import { todayIn } from '../../src/shared/domain/dates'
import { client, registered, registeredAdmin } from './helpers'
import { FeedbackKind } from '../../src/features/feedback/domain/feedback'
import type { IdKindBody, TitleBody } from './bodies'

interface PercentBody {
  entry: TitleBody
}

interface TotalBody {
  total: number
}

interface SentBody {
  message: string
}

/**
 * Typowe ładunki ataków wpisywane w formularze. Zapytania idą przez Drizzle z parametrami,
 * więc tekst ma się zapisać dosłownie jako dane, a nigdy wykonać ani rozszerzyć zapytania.
 */
const sqlPayloads = [
  "'; DROP TABLE time_entries; --",
  "' OR '1'='1",
  '1; SELECT pg_sleep(5)',
  "Robert'); DELETE FROM users;--",
]

interface Entry {
  id: string
  title: string
}

async function withTypes() {
  const account = await registered()
  const types = await account.apiClient.get<Array<IdKindBody>>('/task-types')
  const taskType = types.body.find((type) => type.kind === 'task')!
  const logEntry = (title: string) =>
    account.apiClient.post<Entry>('/time-entries', {
      taskTypeId: taskType.id,
      projectId: null,
      title,
      link: null,
      storyPoints: 1,
      workDate: todayIn({ timeZone: 'Europe/Warsaw' }),
      startTime: null,
      endTime: null,
      durationMinutes: 15,
      note: null,
      running: false,
    })

  return { ...account, logEntry }
}

describe('injection through forms', () => {
  it('Should store SQL in a task title as plain text', async () => {
    const { apiClient, logEntry } = await withTypes()
    const saved = await Promise.all(sqlPayloads.map(logEntry))

    expect(saved.map((response) => response.status)).toEqual(
      sqlPayloads.map(() => 201),
    )
    const day = await apiClient.get<Array<Entry>>(
      `/time-entries?date=${todayIn({ timeZone: 'Europe/Warsaw' })}`,
    )

    expect(day.body.map((entry) => entry.title).sort()).toEqual(
      [...sqlPayloads].sort(),
    )
  })

  it('Should treat % and _ in a search as plain characters', async () => {
    const { apiClient, logEntry } = await withTypes()

    await logEntry('PAY-1 Checkout')
    await logEntry('100% coverage for refunds')
    const percent = await apiClient.get<Array<PercentBody>>(
      `/time-entries/search?q=${encodeURIComponent('0%')}`,
    )

    expect(percent.body.map((task) => task.entry.title)).toEqual([
      '100% coverage for refunds',
    ])
    const wildcard = await apiClient.get<Array<unknown>>(
      `/time-entries/search?q=${encodeURIComponent('__')}`,
    )

    expect(wildcard.body).toEqual([])
  })

  it('Should not find every user with a wildcard in the admin search', async () => {
    await registered()
    const admin = await registeredAdmin()
    const found = await admin.apiClient.get<TotalBody>(
      `/admin/users?q=${encodeURIComponent('%')}`,
    )

    expect(found.status).toBe(200)
    expect(found.body.total).toBe(0)
  })

  it.each(sqlPayloads)('Should refuse to log in with %s', async (payload) => {
    const response = await client().post('/auth/login', {
      login: payload,
      password: payload,
    })

    expect(response.status).toBe(401)
  })

  it('Should answer a malformed id as bad input, not a server error', async () => {
    const { apiClient } = await registered()
    const id = encodeURIComponent("1' OR '1'='1")
    const statuses = [
      (await apiClient.del(`/breaks/${id}`)).status,
      (await apiClient.del(`/time-entries/${id}`)).status,
    ]

    expect(statuses).toEqual([400, 400])
  })

  it('Should keep a bug report with HTML and SQL as plain text', async () => {
    const { apiClient } = await registered()
    const message = `<img src=x onerror=alert(1)> ${sqlPayloads.at(0)}`
    const sent = await apiClient.post<SentBody>('/feedback', {
      kind: FeedbackKind.Bug,
      message,
      page: 'javascript:alert(1)',
      userAgent: '<script>alert(1)</script>',
    })

    expect(sent.status).toBe(201)
    expect(sent.body.message).toBe(message)
  })
})
