import { afterEach, describe, expect, it } from 'vitest'
import {
  parseDsn,
  reportError,
  setMonitoringForTests,
  stackFrames,
} from '#/server/monitoring'
import { HttpMethod } from '../../src/lib/api-client'

interface FetchCall {
  url: string
  init: RequestInit
}

const DSN = 'https://abc123@o42.ingest.de.sentry.io/7'

afterEach(() => setMonitoringForTests({ options: { fetch, dsn: undefined } }))

describe('monitoring (Sentry envelope)', () => {
  it('Should read the EU ingest endpoint and key from the DSN', () => {
    expect(parseDsn({ dsn: DSN })).toEqual({
      endpoint: 'https://o42.ingest.de.sentry.io/api/7/envelope/',
      publicKey: 'abc123',
      dsn: DSN,
    })
    expect(parseDsn({ dsn: '' })).toBeNull()
    expect(parseDsn({ dsn: 'not a url' })).toBeNull()
    expect(parseDsn({ dsn: 'https://o42.ingest.de.sentry.io/7' })).toBeNull()
  })

  it('Should turn a V8 stack into frames, oldest first', () => {
    const frames = stackFrames({
      stack: [
        'Error: boom',
        '    at charge (/app/server/billing.js:10:5)',
        '    at async run (/app/node_modules/hono/dist/x.js:3:1)',
      ].join('\n'),
    })

    expect(frames).toEqual([
      {
        function: 'async run',
        filename: '/app/node_modules/hono/dist/x.js',
        lineno: 3,
        colno: 1,
        in_app: false,
      },
      {
        function: 'charge',
        filename: '/app/server/billing.js',
        lineno: 10,
        colno: 5,
        in_app: true,
      },
    ])
  })

  it('Should read frames without a function name or without a position', () => {
    expect(
      stackFrames({
        stack: [
          'Error: boom',
          '    at /app/server/x.js:7:3',
          '    at fn (native)',
        ].join('\n'),
      }),
    ).toEqual([
      { function: 'fn (native)', in_app: false },
      {
        function: undefined,
        filename: '/app/server/x.js',
        lineno: 7,
        colno: 3,
        in_app: true,
      },
    ])
  })

  it('Should parse a crafted long line in linear time', () => {
    const line = `at )${' (:'.repeat(200_000)}\u0000`
    const started = performance.now()

    stackFrames({ stack: `Error\n${line}` })
    expect(performance.now() - started).toBeLessThan(200)
  })

  it('Should send one envelope with the error and no personal request data', async () => {
    const calls: Array<FetchCall> = []

    setMonitoringForTests({
      options: {
        dsn: DSN,
        fetch: (async (url: string, init: RequestInit) => {
          calls.push({ url, init })

          return new Response(null, { status: 200 })
        }) as unknown as typeof fetch,
      },
    })
    await reportError({
      error: new TypeError('price missing'),
      context: {
        traceId: 't-1',
        method: HttpMethod.POST,
        path: '/api/v1/stripe/webhook',
        userId: 'user-1',
        tags: { area: 'stripe-webhook' },
      },
    })

    expect(calls).toHaveLength(1)
    const { url, init } = calls[0]!

    expect(url).toBe('https://o42.ingest.de.sentry.io/api/7/envelope/')
    expect((init.headers as Record<string, string>)['X-Sentry-Auth']).toContain(
      'sentry_key=abc123',
    )
    const [header, item, raw] = String(init.body).split('\n')

    expect(JSON.parse(header!)).toMatchObject({ dsn: DSN })
    expect(JSON.parse(item!)).toEqual({ type: 'event' })
    const event = JSON.parse(raw!)

    expect(event.exception.values[0]).toMatchObject({
      type: 'TypeError',
      value: 'price missing',
    })
    expect(event.request).toEqual({
      method: HttpMethod.POST,
      url: '/api/v1/stripe/webhook',
    })
    expect(event.user).toEqual({ id: 'user-1' })
    expect(event.tags).toEqual({ trace_id: 't-1', area: 'stripe-webhook' })
    expect(raw).not.toMatch(/ip_address|cookie|authorization/i)
  })

  it('Should do nothing without a DSN and never throw when Sentry is down', async () => {
    let called = 0

    setMonitoringForTests({
      options: {
        dsn: null,
        fetch: async () => {
          called++

          return new Response(null)
        },
      },
    })
    await reportError({ error: new Error('x') })
    expect(called).toBe(0)

    setMonitoringForTests({
      options: {
        dsn: DSN,
        fetch: async () => {
          throw new Error('network down')
        },
      },
    })
    await expect(
      reportError({ error: new Error('x') }),
    ).resolves.toBeUndefined()
  })
})
