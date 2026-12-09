import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '#/lib/api-client'
import { z } from '#/lib/zod'
import {
  ErrorCode,
  errorCodeOf,
  httpStatusOf,
  isServerSide,
} from '#/shared/domain/error-code'
import type { ServerErrorCode } from '#/shared/domain/error-code'

const serverCodes = Object.values(ErrorCode).filter(
  (code): code is ServerErrorCode =>
    code !== ErrorCode.Network && code !== ErrorCode.InvalidResponse,
)

describe('error codes', () => {
  it.each(serverCodes)(
    'Should turn %s into a status and back into the same code',
    (code) => {
      expect(errorCodeOf(httpStatusOf(code))).toBe(code)
    },
  )

  it.each([
    [418, ErrorCode.Validation],
    [422, ErrorCode.Validation],
    [504, ErrorCode.Server],
  ])('Should map an unlisted status %i to %s', (status, code) => {
    expect(errorCodeOf(status)).toBe(code)
  })

  it('Should treat only server and upstream problems as server side', () => {
    expect(Object.values(ErrorCode).filter(isServerSide)).toEqual([
      ErrorCode.Server,
      ErrorCode.UpstreamFailed,
      ErrorCode.Unavailable,
    ])
  })
})

describe('api client failures', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  const respond = (status: number, body: unknown) =>
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json(body, {
          status,
          headers: { 'Content-Type': 'application/problem+json' },
        }),
      ),
    )

  it('Should describe a problem with its code and a typed reason', async () => {
    respond(409, {
      code: 'auth.username_taken',
      detail: 'Taken',
      errors: { username: ['Taken'] },
    })
    const result = await apiRequest('/api/v1/x', {
      method: 'POST',
      schema: z.undefined(),
      retryOnUnauthorized: false,
    })

    expect(result).toEqual({
      ok: false,
      error: {
        code: ErrorCode.Conflict,
        reason: 'auth.username_taken',
        message: 'Taken',
        fieldErrors: { username: ['Taken'] },
        traceId: undefined,
      },
    })
  })

  it('Should keep the server text when a reason is unknown to this version', async () => {
    respond(400, { code: 'future.reason', detail: 'Something new' })
    const result = await apiRequest('/api/v1/x', {
      schema: z.undefined(),
      retryOnUnauthorized: false,
    })

    expect(
      result.ok ? null : [result.error.reason, result.error.message],
    ).toEqual([null, 'Something new'])
  })

  it('Should report a lost connection as a network error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch')
      }),
    )
    const result = await apiRequest('/api/v1/x', {
      schema: z.undefined(),
      retryOnUnauthorized: false,
    })

    expect(result.ok ? null : result.error.code).toBe(ErrorCode.Network)
  })

  it('Should report a response that breaks the schema', async () => {
    respond(200, { unexpected: true })
    const result = await apiRequest('/api/v1/x', {
      schema: z.object({ id: z.string() }),
      retryOnUnauthorized: false,
    })

    expect(result.ok ? null : result.error.code).toBe(ErrorCode.InvalidResponse)
  })
})
