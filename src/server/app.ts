import { randomUUID } from 'node:crypto'
import { Hono } from 'hono'
import type { Context, MiddlewareHandler } from 'hono'
import { getCookie } from 'hono/cookie'
import { HTTPException } from 'hono/http-exception'
import { secureHeaders } from 'hono/secure-headers'
import { LOCALE_COOKIE, isLocale, Locale } from '#/i18n/config'
import { site } from '#/config/site'
import { isCutOff } from '#/features/auth/data/server/access.server'
import {
  ACCESS_COOKIE,
  verifyAccessToken,
} from '#/features/auth/data/server/tokens.server'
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
import { workSessionRoutes } from '#/features/work-time/controllers/routes.server'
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
import { resolveWorkspace } from '#/features/workspaces/data/server/repository.server'
import { WORKSPACE_COOKIE } from '#/features/workspaces/domain/workspaces'
import { MonitoringLevel } from '#/server/monitoring'
import { ErrorReason } from '#/shared/domain/error-reason'

const VERSION = '1.0.0'

interface DetectLocaleProps {
  cookie: string | undefined
  header: string | undefined
}

function detectLocale(props: DetectLocaleProps): Locale {
  const { cookie, header } = props

  const hasLocaleCookie = isLocale(cookie)
  if (hasLocaleCookie) {
    return cookie
  }

  const toLowerCaseStartsWithPl = header?.toLowerCase().startsWith('pl')

  const headerLocale = toLowerCaseStartsWithPl ? Locale.Pl : Locale.En

  return headerLocale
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
    void reportError({
      error: new Error(`Launch check: ${problems.join('; ')}`),
      context: {
        level: MonitoringLevel.Warning,
        tags: { area: 'launch-check' },
      },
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
    detectLocale({
      cookie: getCookie(context, LOCALE_COOKIE),
      header: context.req.header('accept-language'),
    }),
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
    throw new ApiError(ErrorReason.AuthForbidden, ErrorCode.Forbidden)
  }

  await next()
})

/** Wymaga ważnego access tokenu z ciasteczka httpOnly (BFF: strona nigdy nie widzi tokenu). */
const requireAuth: MiddlewareHandler<AppEnv> = async (context, next) => {
  const token = getCookie(context, ACCESS_COOKIE)
  const claims = token ? await verifyAccessToken({ token }) : null
  // Konto zablokowane albo usunięte przed chwilą: token jeszcze ważny, ale dostęp już odcięty.
  const isAnonymousOrCutOff = !claims || isCutOff({ userId: claims.userId })
  if (isAnonymousOrCutOff) {
    throw new ApiError(ErrorReason.AuthNoSession, ErrorCode.Unauthorized)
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
    await resolveWorkspace({
      userId: context.get('userId'),
      requested: getCookie(context, WORKSPACE_COOKIE),
    }),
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
  '/work-sessions': workSessionRoutes,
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

api.get('/meta', (context) => {
  const environment = serverEnv.isProduction ? 'Production' : 'Development'

  return context.json({
    name: site.name,
    version: VERSION,
    environment,
    serverTime: new Date().toISOString(),
  })
})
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

interface LocaleOfProps {
  localeContext: LocaleContext
}

/** Locale z middleware; przy błędzie przed middleware (np. zły nagłówek) — angielski. */
const localeOf = (props: LocaleOfProps) => {
  const { localeContext } = props

  return localeContext.get('locale') ?? Locale.En
}

interface RespondProps {
  context: Context<AppEnv>
  body: ReturnType<typeof problem>
}

/**
 * Skaner bez sesji dostaje 401 pod każdym adresem, istniejącym czy nie, więc nie odróżni
 * prawdziwych endpointów od zmyślonych. Zalogowany dostaje zwykłe 404 (tak samo jak
 * zwykły użytkownik pod /admin, patrz requireAdmin).
 */
/** Jedyne miejsce, gdzie odpowiedź z błędem dostaje status HTTP (z Problem Details). */
const respond = (props: RespondProps) => {
  const { context, body } = props

  return context.json(body, body.status)
}

api.notFound(async (context) => {
  const token = getCookie(context, ACCESS_COOKIE)
  const claims = token ? await verifyAccessToken({ token }) : null
  const locale = localeOf({ localeContext: context })
  if (claims) {
    return respond({
      context,
      body: problem({
        locale,
        reason: ErrorReason.NotFound,
        code: ErrorCode.NotFound,
      }),
    })
  }

  return respond({
    context,
    body: problem({
      locale,
      reason: ErrorReason.AuthNoSession,
      code: ErrorCode.Unauthorized,
    }),
  })
})

api.onError(async (error, context) => {
  const locale = localeOf({ localeContext: context })
  const traceId = context.get('traceId')
  const isErrorApiError = error instanceof ApiError

  const known = isErrorApiError ? error : fromDatabaseError({ error })
  const isStripeInPath = context.req.path.includes('/stripe/')

  const webhookTags = isStripeInPath ? { area: 'stripe-webhook' } : {}

  const where = {
    traceId,
    method: context.req.method,
    path: context.req.path,
    userId: context.get('userId') as string | undefined,
    tags: webhookTags as Record<string, string>,
  }
  if (known) {
    // Znane błędy po stronie serwera (np. Stripe niedostępny) też chcemy widzieć, jako ostrzeżenia.
    const isServerError = isServerSide(known.code)
    if (isServerError) {
      await reportError({
        error,
        context: {
          ...where,
          level: MonitoringLevel.Warning,
          tags: { ...where.tags, code: known.reason },
        },
      })
    }

    const fields = known.field ? [known.field] : []

    return respond({
      context,
      body: problem({
        locale,
        reason: known.reason,
        code: known.code,
        fields: fields,
        traceId,
      }),
    })
  }

  const isHttpException = error instanceof HTTPException
  if (isHttpException) {
    return respond({
      context,
      body: problem({
        locale,
        reason: ErrorReason.ValidationInvalid,
        code: errorCodeOf({ status: error.status }),
        fields: [],
        traceId,
      }),
    })
  }

  console.error(
    '[api] %s %s %s',
    traceId,
    context.req.method,
    context.req.path,
    error,
  )
  await reportError({ error, context: where })

  return respond({
    context,
    body: problem({
      locale,
      reason: ErrorReason.ServerUnexpected,
      code: ErrorCode.Server,
      fields: [],
      traceId,
    }),
  })
})
