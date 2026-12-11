/**
 * Zgłaszanie błędów serwera do Sentry bez SDK: jedno żądanie HTTP (Envelope API) na błąd.
 * Bez SENTRY_DSN nic nie wysyłamy, błąd zostaje tylko w logach.
 *
 * Wysyłamy wyłącznie: typ i treść błędu, stos wywołań, metodę i ścieżkę żądania (bez query),
 * identyfikator śledzenia i id użytkownika. Nigdy treści żądań, nagłówków, ciasteczek ani adresu IP.
 */
import { randomUUID } from 'node:crypto'
import { serverEnv } from './env'
import { HttpMethod } from '#/lib/api-client'

interface Dsn {
  endpoint: string
  publicKey: string
  dsn: string
}

export interface ParseDsnProps {
  dsn: string | null
}

export function parseDsn(props: ParseDsnProps): Dsn | null {
  const { dsn } = props

  if (!dsn) {
    return null
  }

  try {
    const url = new URL(dsn)
    const projectId = url.pathname.replace(/^\/|\/$/g, '')
    const isInvalidDsn = !url.username || !projectId
    if (isInvalidDsn) {
      return null
    }

    const endpoint = `${url.protocol}//${url.host}/api/${projectId}/envelope/`

    return {
      endpoint,
      publicKey: url.username,
      dsn,
    }
  } catch {
    return null
  }
}

interface Frame {
  function?: string
  filename?: string
  lineno?: number
  colno?: number
  in_app: boolean
}

const POSITION_RE = /:(\d+):(\d+)$/

/**
 * Jedna ramka „at fn (plik:linia:kolumna)” albo „at plik:linia:kolumna”. Bez jednego
 * wyrażenia regularnego na całą linię: takie z dwoma leniwymi grupami ma wielomianowy
 * backtracking (ReDoS), a linia z komunikatu błędu może pochodzić od użytkownika.
 */
function parseFrame(line: string): Frame | null {
  const text = line.trim()
  const isNotFrame = !text.startsWith('at ')
  if (isNotFrame) {
    return null
  }

  const rest = text.slice(3)
  const restEndsWith = rest.endsWith(')')

  const open = restEndsWith ? rest.lastIndexOf(' (') : -1
  const hasLocation = open >= 0

  const location = hasLocation ? rest.slice(open + 2, -1) : rest
  const position = POSITION_RE.exec(location)
  if (!position) {
    return { function: rest, in_app: false }
  }

  const file = location.slice(0, position.index)
  const functionValue = hasLocation ? rest.slice(0, open) : undefined
  const lineno = Number(position[1])
  const colno = Number(position[2])
  const in_app = !file.includes('node_modules') && !file.startsWith('node:')

  return {
    function: functionValue,
    filename: file,
    lineno,
    colno,
    in_app,
  }
}

export interface StackFramesProps {
  stack: string | undefined
}

/** Ramki stosu V8 („at fn (plik:linia:kolumna)”), od najstarszej, jak oczekuje Sentry. */
export function stackFrames(props: StackFramesProps): Array<Frame> {
  const { stack } = props

  if (!stack) {
    return []
  }

  return stack
    .split('\n')
    .slice(1)
    .map(parseFrame)
    .filter((frame): frame is Frame => frame !== null)
    .reverse()
}

/** Poziom zgłoszenia w Sentry. */
export enum MonitoringLevel {
  Error = 'error',
  Warning = 'warning',
}

export interface ErrorContext {
  traceId?: string
  method?: string
  path?: string
  userId?: string
  /** Dodatkowe znaczniki do filtrowania w Sentry, np. { area: 'stripe-webhook' }. */
  tags?: Record<string, string>
  level?: MonitoringLevel
}

let fetcher: typeof fetch = (...callArguments) => fetch(...callArguments)
let dsnOverride: string | null | undefined

export interface MonitoringTestOptions {
  fetch?: typeof fetch
  dsn?: string | null
}

export interface SetMonitoringForTestsProps {
  options: MonitoringTestOptions
}

/** Tylko testy: własny fetch i DSN. */
export function setMonitoringForTests(props: SetMonitoringForTestsProps) {
  const { options } = props

  if (options.fetch) {
    fetcher = options.fetch
  }

  dsnOverride = options.dsn
}

export interface BuildEventProps {
  error: unknown
  context?: ErrorContext
}

export function buildEvent(props: BuildEventProps) {
  const { error, context = {} } = props

  const isErrorError = error instanceof Error

  const caughtError = isErrorError
    ? error
    : new Error(String(error ?? 'Unknown error'))

  const event_id = randomUUID().replace(/-/g, '')
  const timestamp = Date.now() / 1000
  const level = context.level ?? MonitoringLevel.Error
  const environment = serverEnv.isProduction ? 'production' : 'development'
  const server_name = process.env.FLY_MACHINE_ID ?? undefined

  const optionalRelease = serverEnv.release
    ? { release: serverEnv.release }
    : {}
  const hasMethodAndHasPath = context.method && context.path

  const optionalRequest = hasMethodAndHasPath
    ? { request: { method: context.method, url: context.path } }
    : {}
  const optionalUser = context.userId ? { user: { id: context.userId } } : {}
  const optionalTraceId = context.traceId ? { trace_id: context.traceId } : {}

  return {
    event_id,
    timestamp,
    platform: 'node',
    level,
    environment,
    ...optionalRelease,
    server_name,
    exception: {
      values: [
        {
          type: caughtError.name,
          value: caughtError.message,
          stacktrace: { frames: stackFrames({ stack: caughtError.stack }) },
        },
      ],
    },
    ...optionalRequest,
    ...optionalUser,
    tags: {
      ...optionalTraceId,
      ...context.tags,
    },
  }
}

export interface ReportErrorProps {
  error: unknown
  context?: ErrorContext
}

/**
 * Zgłasza błąd (log zawsze, Sentry gdy skonfigurowany). Nigdy nie rzuca i nie blokuje odpowiedzi
 * na dłużej niż 3 s; błąd wysyłki ląduje tylko w logach.
 */
export async function reportError(props: ReportErrorProps): Promise<void> {
  const { error, context = {} } = props

  const override = dsnOverride
  const noDsnOverride = override === undefined

  const dsn = noDsnOverride ? serverEnv.sentryDsn : override

  const target = parseDsn({
    dsn: dsn,
  })
  if (!target) {
    return
  }

  const event = buildEvent({ error, context })
  const body = [
    JSON.stringify({
      event_id: event.event_id,
      dsn: target.dsn,
      sent_at: new Date().toISOString(),
    }),
    JSON.stringify({ type: 'event' }),
    JSON.stringify(event),
  ].join('\n')

  try {
    const response = await fetcher(target.endpoint, {
      method: HttpMethod.POST,
      headers: {
        'Content-Type': 'application/x-sentry-envelope',
        'X-Sentry-Auth': `Sentry sentry_version=7, sentry_client=timeblame/1.0, sentry_key=${target.publicKey}`,
      },
      body,
      signal: AbortSignal.timeout(3000),
    })
    if (!response.ok) {
      console.error(
        `[monitoring] Sentry odrzucił zgłoszenie: ${response.status}`,
      )
    }
  } catch (sendError) {
    console.error('[monitoring] nie udało się wysłać zgłoszenia', sendError)
  }
}

let processHooks = false

/** Błędy poza żądaniami (np. nieobsłużone obietnice) też trafiają do Sentry. */
export function installProcessHandlers() {
  if (processHooks) {
    return
  }

  processHooks = true
  process.on('unhandledRejection', (reason) => {
    console.error('[process] unhandledRejection', reason)
    void reportError({ error: reason, context: { tags: { area: 'process' } } })
  })
}
