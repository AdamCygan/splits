import {
  ACCESS_COOKIE,
  ACCESS_COOKIE_PATH,
  ACCESS_TOKEN_MINUTES,
  REFRESH_COOKIE,
  REFRESH_COOKIE_PATH,
  REFRESH_TOKEN_DAYS,
} from '../data/tokens.server'
import type { OpenedSession } from '../data/repository.server'
import { serverEnv } from '#/server/env'
import { clientIp } from '#/server/http/client-ip'
import type { Context } from 'hono'
import { deleteCookie, setCookie } from 'hono/cookie'
import { createRemoteJWKSet } from 'jose'

export const secure = serverEnv.appUrl.startsWith('https://')

export function requestMeta(context: Context) {
  return {
    ip: clientIp(context.req, serverEnv.clientIpHeader),
    userAgent: context.req.header('user-agent') ?? null,
  }
}

/**
 * Ustawia oba ciasteczka sesji i zwraca odpowiedź bez tokenów (BFF).
 * SameSite=Strict: ciasteczka nie idą z żadnym żądaniem zaczętym na obcej stronie.
 */
export function respondWithSession(context: Context, opened: OpenedSession) {
  const cookie = { httpOnly: true, secure, sameSite: 'Strict' } as const

  setCookie(context, ACCESS_COOKIE, opened.accessToken, {
    ...cookie,
    path: ACCESS_COOKIE_PATH,
    maxAge: ACCESS_TOKEN_MINUTES * 60,
  })
  setCookie(context, REFRESH_COOKIE, opened.refreshToken, {
    ...cookie,
    path: REFRESH_COOKIE_PATH,
    maxAge: REFRESH_TOKEN_DAYS * 86_400,
  })

  return opened.session
}

/** Wylogowanie w tej przeglądarce: znikają oba ciasteczka sesji. */
export function clearSessionCookies(context: Context) {
  deleteCookie(context, ACCESS_COOKIE, { path: ACCESS_COOKIE_PATH, secure })
  deleteCookie(context, REFRESH_COOKIE, { path: REFRESH_COOKIE_PATH, secure })
}

// ---------------------------------------------------------------------------
// Google (OAuth 2.0 + OpenID Connect, kod autoryzacyjny z PKCE)
// ---------------------------------------------------------------------------

export const GOOGLE_COOKIE_PATH = '/api/v1/auth/google'

export const googleJwks = createRemoteJWKSet(
  new URL('https://www.googleapis.com/oauth2/v3/certs'),
)

export const googleCallback = () =>
  `${serverEnv.appUrl}/api/v1/auth/google/callback`

/** Tylko ścieżki w obrębie aplikacji (bez „//host”), żeby nikt nie zrobił z nas przekierowania na obcą stronę. */
export const safeRedirect = (value: string | undefined) =>
  value && /^\/(?!\/)[\w\-./?=&%#]*$/.test(value) ? value : '/app'
