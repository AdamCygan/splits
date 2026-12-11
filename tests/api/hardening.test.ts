import { describe, expect, it } from 'vitest'
import { todayIn } from '../../src/shared/domain/dates'
import { MAX_BODY_BYTES, readBody } from '#/server/http/body-limit'
import { client, registered } from './helpers'
import { ErrorCode } from '#/shared/domain/error-code'
import { HttpMethod } from '../../src/lib/api-client'
import type { TaskTypeBody } from './bodies'
import { ErrorReason } from '../../src/shared/domain/error-reason'

interface Problem {
  code: string
  errors: Record<string, Array<string>>
}
interface EntryWithLinkProps {
  link: string
}

async function entryWithLink(props: EntryWithLinkProps) {
  const { link } = props

  const { apiClient } = await registered()
  const types = await apiClient.get<Array<TaskTypeBody>>('/task-types')
  const task = types.body.find((taskType) => taskType.kind === 'task')!

  const isRequiredStoryPointsRequirement =
    task.storyPointsRequirement === 'required'

  const storyPoints = isRequiredStoryPointsRequirement ? 2 : null

  return apiClient.post<Problem>('/time-entries', {
    taskTypeId: task.id,
    projectId: null,
    title: 'Linked task',
    link,
    storyPoints,
    workDate: todayIn({ timeZone: 'Europe/Warsaw' }),
    startTime: null,
    endTime: null,
    durationMinutes: 30,
    note: null,
    running: false,
  })
}

describe('API hardening', () => {
  it('Should send headers that stop the JSON from being run, framed or cached', async () => {
    const response = await client().get('/meta')

    expect(response.headers.get('content-security-policy')).toBe(
      "default-src 'none'; frame-ancestors 'none'; sandbox",
    )
    expect(response.headers.get('strict-transport-security')).toBe(
      'max-age=63072000; includeSubDomains',
    )
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect(response.headers.get('cache-control')).toBe('no-store')
  })

  it('Should refuse a request body over the limit before parsing it', async () => {
    const response = await client().post<Problem>('/auth/login', {
      login: 'x',
      password: 'x'.repeat(MAX_BODY_BYTES),
    })

    expect(response.status).toBe(413)
    expect(response.body.code).toBe(ErrorReason.ValidationTooLarge)
  })

  it('Should stop reading a streamed body without Content-Length at the limit', async () => {
    const chunk = new Uint8Array(64 * 1024)
    let sent = 0
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent += chunk.byteLength
        controller.enqueue(chunk)
      },
    })
    const request = new Request('http://localhost/x', {
      method: HttpMethod.POST,
      body: stream,
      duplex: 'half',
    } as RequestInit)

    await expect(readBody({ request })).rejects.toMatchObject({
      reason: ErrorReason.ValidationTooLarge,
      code: ErrorCode.PayloadTooLarge,
      status: 413,
    })
    expect(sent).toBeLessThan(MAX_BODY_BYTES * 2)
  })

  it.each([
    ['a foreign Origin', { Origin: 'https://evil.example.net' }],
    ['Sec-Fetch-Site: cross-site', { 'Sec-Fetch-Site': 'cross-site' }],
  ])('Should refuse a session request with %s', async (_unused, headers) => {
    const response = await client().post('/auth/refresh', undefined, headers)

    expect(response.status).toBe(403)
  })

  it.each([
    'javascript:alert(document.cookie)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
  ])('Should reject the task link %s', async (link) => {
    const response = await entryWithLink({ link })

    expect(response.status).toBe(400)
    expect(Object.keys(response.body.errors)).toEqual(['link'])
  })

  it('Should keep an https task link', async () => {
    const response = await entryWithLink({
      link: 'https://jira.example.com/browse/PH-1',
    })

    expect(response.status).toBe(201)
  })
})
