import { randomUUID } from 'node:crypto'
import { Hono } from 'hono'
import type { Context, MiddlewareHandler } from 'hono'
import { getCookie } from 'hono/cookie'
import { HTTPException } from 'hono/http-exception'
import { secureHeaders } from 'hono/secure-headers'
import { LOCALE_COOKIE, isLocale } from '#/i18n/config'
import type { Locale } from '#/i18n/config'
import { site } from '#/config/site'
import { isCutOff } from '#/features/auth/data/access.server'
import {
  ACCESS_COOKIE,
  verifyAccessToken,
} from '#/features/auth/data/tokens.server'
import { database, ensureMigrated } from './db/client'
import { serverEnv } from './env'
import { accountRoutes } from '#/features/account/controllers/routes.server'
import { adminRoutes } from '#/features/admin/controllers/routes.server'
import { bootstrapRoutes } from '#/features/app/controllers/routes.server'
import {
  billingRoutes,
  stripeWebhookRoutes,
} from '#/features/billing/controllers/routes.server'
import { authRoutes } from '#/features/auth/controllers/routes.server'
import { testRoutes } from './test-routes'
import { projectRoutes } from '#/features/projects/controllers/routes.server'
import { scaleRoutes } from '#/features/story-points/controllers/routes.server'
import { settingsRoutes } from '#/features/settings/controllers/routes.server'
import { statusRoutes } from '#/features/task-statuses/controllers/routes.server'
import { tagRoutes } from '#/features/tags/controllers/routes.server'
import { taskTypeRoutes } from '#/features/task-types/controllers/routes.server'
import { templateRoutes } from '#/features/templates/controllers/routes.server'
import { entryRoutes } from '#/features/time-entries/controllers/routes.server'
import { breakRoutes } from '#/features/breaks/controllers/routes.server'
import { dayOffRoutes } from '#/features/days-off/controllers/routes.server'
import { sprintRoutes } from '#/features/sprints/controllers/routes.server'
import type { AppEnv } from './http/context'
import { ApiError, fromDatabaseError, problem } from './http/errors'
import {
  ErrorCode,
  errorCodeOf,
  isServerSide,
} from '#/shared/domain/error-code'
import { sameOrigin } from './http/origin'
import { limitBody } from './http/body-limit'
import { startMaintenance } from './maintenance'
import { installProcessHandlers, reportError } from './monitoring'
import { launchProblems } from '#/config/launch-check'
import { feedbackRoutes } from '#/features/feedback/controllers/routes.server'
import { workspaceRoutes } from '#/features/workspaces/controllers/routes.server'
import { resolveWorkspace } from '#/features/workspaces/data/repository.server'
import { WORKSPACE_COOKIE } from '#/features/workspaces/domain/workspaces'

const VERSION = '1.0.0'

function detectLocale(
  cookie: string | undefined,
  header: string | undefined,
): Locale {
  const hasLocaleCookie = isLocale(cookie)
  if (hasLocaleCookie) {
    return cookie
  }

  return header?.toLowerCase().startsWith('pl') ? 'pl' : 'en'
}

/**
 * API pod /api/v1. Jeden proces z resztą aplikacji (TanStack Start), więc frontend
 * woła je pod tym samym adresem i nie potrzebuje CORS.
 */
installProcessHandlers()

// Sprzątanie bazy co godzinę (konta demo, stare tokeny). W testach uruchamiane ręcznie.
if (serverEnv.isProduction) {
  startMaintenance()
}

// Produkcja z placeholderami w danych firmy: głośne ostrzeżenie w logach i w Sentry (pnpm check:launch).
if (serverEnv.isProduction) {
  const problems = launchProblems()
  const hasProblems = problems.length > 0
  if (hasProblems) {
    console.warn(
      `[launch] Do uzupełnienia przed startem:\n - ${problems.join('\n - ')}`,
    )
    void reportError(new Error(`Launch check: ${problems.join('; ')}`), {
      level: 'warning',
      tags: { area: 'launch-check' },
    })
  }
}

export const api = new Hono<AppEnv>().basePath('/api/v1')

api.use(
  '*',
  secureHeaders({
    crossOriginResourcePolicy: 'same-origin',
    // API zwraca JSON i zrzuty ekranu: nic z odpowiedzi nie może się wykonać ani osadzić,
    // a sandbox odcina skrypty nawet w obrazie otwartym bezpośrednio w karcie.
    contentSecurityPolicy: {
      defaultSrc: ["'none'"],
      frameAncestors: ["'none'"],
      sandbox: [],
    },
    strictTransportSecurity: 'max-age=63072000; includeSubDomains',
  }),
)
api.use('*', async (context, next) => {
  context.set('traceId', randomUUID())
  context.set(
    'locale',
    detectLocale(
      getCookie(context, LOCALE_COOKIE),
      context.req.header('accept-language'),
    ),
  )
  context.header('Cache-Control', 'no-store')
  await ensureMigrated()
  await next()
})
api.use('*', limitBody)

/**
 * Sesja jedzie w ciasteczkach, więc każdy zapis musi przyjść z naszej strony (ochrona przed CSRF,
 * obok SameSite=Strict). Wyjątek: webhook Stripe, uwierzytelniony podpisem, a nie ciasteczkiem.
 */
const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

api.use('*', async (context, next) => {
  const isRead = READ_METHODS.has(context.req.method)
  const isStripeWebhook = context.req.path.startsWith('/api/v1/stripe/')
  const allowed = sameOrigin({
    origin: context.req.header('origin'),
    fetchSite: context.req.header('sec-fetch-site'),
    requestUrl: context.req.url,
    appUrl: serverEnv.appUrl,
  })
  const isBlockedWrite = !isRead && !isStripeWebhook && !allowed
  if (isBlockedWrite) {
    throw new ApiError('auth.forbidden', ErrorCode.Forbidden)
  }

  await next()
})

/** Wymaga ważnego access tokenu z ciasteczka httpOnly (BFF: strona nigdy nie widzi tokenu). */
const requireAuth: MiddlewareHandler<AppEnv> = async (context, next) => {
  const token = getCookie(context, ACCESS_COOKIE)
  const claims = token ? await verifyAccessToken(token) : null
  // Konto zablokowane albo usunięte przed chwilą: token jeszcze ważny, ale dostęp już odcięty.
  const isAnonymousOrCutOff = !claims || isCutOff(claims.userId)
  if (isAnonymousOrCutOff) {
    throw new ApiError('auth.no_session', ErrorCode.Unauthorized)
  }

  context.set('userId', claims.userId)
  context.set('sessionId', claims.sessionId)
  await next()
}

/**
 * Bieżąca przestrzeń: z ciasteczka tej przeglądarki, jeśli należy do konta, inaczej pierwsza.
 * Każde zapytanie o dane pracy filtruje potem po niej (scopeOf).
 */
const withWorkspace: MiddlewareHandler<AppEnv> = async (context, next) => {
  context.set(
    'workspaceId',
    await resolveWorkspace(
      context.get('userId'),
      getCookie(context, WORKSPACE_COOKIE),
    ),
  )
  await next()
}

const protectedRoutes = {
  '/account': accountRoutes,
  '/settings': settingsRoutes,
  '/story-point-scale': scaleRoutes,
  '/task-types': taskTypeRoutes,
  '/task-statuses': statusRoutes,
  '/sprints': sprintRoutes,
  '/days-off': dayOffRoutes,
  '/breaks': breakRoutes,
  '/projects': projectRoutes,
  '/tags': tagRoutes,
  '/time-entries': entryRoutes,
  '/quick-templates': templateRoutes,
  '/billing': billingRoutes,
  '/bootstrap': bootstrapRoutes,
  '/feedback': feedbackRoutes,
  '/workspaces': workspaceRoutes,
  '/admin': adminRoutes,
} as const

api.get('/meta', (context) =>
  context.json({
    name: site.name,
    version: VERSION,
    environment: serverEnv.isProduction ? 'Production' : 'Development',
    serverTime: new Date().toISOString(),
  }),
)
api.get('/health', async (context) => {
  await database.execute('select 1')

  return context.json({ status: 'ok' })
})
api.route('/auth', authRoutes)
// Webhook Stripe: bez logowania, uwierzytelniony podpisem Stripe-Signature.
api.route('/stripe', stripeWebhookRoutes)

// Tylko testy e2e (ENABLE_TEST_ROUTES=1 poza produkcją): konto z danymi, skrzynka e-maili.
if (serverEnv.testRoutes) {
  api.route('/test', testRoutes)
}

for (const [path, routes] of Object.entries(protectedRoutes)) {
  api.use(path, requireAuth, withWorkspace)
  api.use(`${path}/*`, requireAuth, withWorkspace)
  api.route(path, routes)
}

interface LocaleContext {
  get: (key: 'locale') => Locale | undefined
}

/** Locale z middleware; przy błędzie przed middleware (np. zły nagłówek) — angielski. */
const localeOf = (localeContext: LocaleContext) =>
  localeContext.get('locale') ?? 'en'

/**
 * Skaner bez sesji dostaje 401 pod każdym adresem, istniejącym czy nie, więc nie odróżni
 * prawdziwych endpointów od zmyślonych. Zalogowany dostaje zwykłe 404 (tak samo jak
 * zwykły użytkownik pod /admin, patrz requireAdmin).
 */
/** Jedyne miejsce, gdzie odpowiedź z błędem dostaje status HTTP (z Problem Details). */
const respond = (context: Context<AppEnv>, body: ReturnType<typeof problem>) =>
  context.json(body, body.status)

api.notFound(async (context) => {
  const token = getCookie(context, ACCESS_COOKIE)
  const claims = token ? await verifyAccessToken(token) : null
  const locale = localeOf(context)
  if (claims) {
    return respond(context, problem(locale, 'not_found', ErrorCode.NotFound))
  }

  return respond(
    context,
    problem(locale, 'auth.no_session', ErrorCode.Unauthorized),
  )
})

api.onError(async (error, context) => {
  const locale = localeOf(context)
  const traceId = context.get('traceId')
  const known = error instanceof ApiError ? error : fromDatabaseError(error)
  const where = {
    traceId,
    method: context.req.method,
    path: context.req.path,
    userId: context.get('userId') as string | undefined,
    tags: (context.req.path.includes('/stripe/')
      ? { area: 'stripe-webhook' }
      : {}) as Record<string, string>,
  }
  if (known) {
    // Znane błędy po stronie serwera (np. Stripe niedostępny) też chcemy widzieć, jako ostrzeżenia.
    const isServerError = isServerSide(known.code)
    if (isServerError) {
      await reportError(error, {
        ...where,
        level: 'warning',
        tags: { ...where.tags, code: known.reason },
      })
    }

    return respond(
      context,
      problem(
        locale,
        known.reason,
        known.code,
        known.field ? [known.field] : [],
        traceId,
      ),
    )
  }

  const isHttpException = error instanceof HTTPException
  if (isHttpException) {
    return respond(
      context,
      problem(
        locale,
        'validation.invalid',
        errorCodeOf(error.status),
        [],
        traceId,
      ),
    )
  }

  console.error(
    '[api] %s %s %s',
    traceId,
    context.req.method,
    context.req.path,
    error,
  )
  await reportError(error, where)

  return respond(
    context,
    problem(locale, 'server.unexpected', ErrorCode.Server, [], traceId),
  )
})
