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
import { HttpMethod } from '../../src/lib/api-client'
import { ErrorReason } from '../../src/shared/domain/error-reason'

const serverCodes = Object.values(ErrorCode).filter(
  (code): code is ServerErrorCode => {
    const isServerCode =
      code !== ErrorCode.Network && code !== ErrorCode.InvalidResponse

    return isServerCode
  },
)

describe('error codes', () => {
  it.each(serverCodes)(
    'Should turn %s into a status and back into the same code',
    (code) => {
      expect(errorCodeOf({ status: httpStatusOf({ code }) })).toBe(code)
    },
  )

  it.each([
    [418, ErrorCode.Validation],
    [422, ErrorCode.Validation],
    [504, ErrorCode.Server],
  ])('Should map an unlisted status %i to %s', (status, code) => {
    expect(errorCodeOf({ status })).toBe(code)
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

  interface RespondProps {
    status: number
    body: unknown
  }

  const respond = (props: RespondProps) => {
    const { status, body } = props

    return vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json(body, {
          status,
          headers: { 'Content-Type': 'application/problem+json' },
        }),
      ),
    )
  }

  it('Should describe a problem with its code and a typed reason', async () => {
    respond({
      status: 409,
      body: {
        code: ErrorReason.AuthUsernameTaken,
        detail: 'Taken',
        errors: { username: ['Taken'] },
      },
    })
    const result = await apiRequest({
      path: '/api/v1/x',
      options: {
        method: HttpMethod.POST,
        schema: z.undefined(),
        retryOnUnauthorized: false,
      },
    })

    expect(result).toEqual({
      ok: false,
      error: {
        code: ErrorCode.Conflict,
        reason: ErrorReason.AuthUsernameTaken,
        message: 'Taken',
        fieldErrors: { username: ['Taken'] },
        traceId: undefined,
      },
    })
  })

  it('Should keep the server text when a reason is unknown to this version', async () => {
    respond({
      status: 400,
      body: { code: 'future.reason', detail: 'Something new' },
    })
    const result = await apiRequest({
      path: '/api/v1/x',
      options: {
        schema: z.undefined(),
        retryOnUnauthorized: false,
      },
    })

    const actual = result.ok
      ? null
      : [result.error.reason, result.error.message]

    expect(actual).toEqual([null, 'Something new'])
  })

  it('Should report a lost connection as a network error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch')
      }),
    )
    const result = await apiRequest({
      path: '/api/v1/x',
      options: {
        schema: z.undefined(),
        retryOnUnauthorized: false,
      },
    })

    const networkCode = result.ok ? null : result.error.code

    expect(networkCode).toBe(ErrorCode.Network)
  })

  it('Should report a response that breaks the schema', async () => {
    respond({ status: 200, body: { unexpected: true } })
    const result = await apiRequest({
      path: '/api/v1/x',
      options: {
        schema: z.object({ id: z.string() }),
        retryOnUnauthorized: false,
      },
    })

    const invalidResponseCode = result.ok ? null : result.error.code

    expect(invalidResponseCode).toBe(ErrorCode.InvalidResponse)
  })
})
