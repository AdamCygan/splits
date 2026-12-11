import {
  ACCESS_COOKIE,
  ACCESS_COOKIE_PATH,
  ACCESS_TOKEN_MINUTES,
  REFRESH_COOKIE,
  REFRESH_COOKIE_PATH,
  REFRESH_TOKEN_DAYS,
} from '../data/server/tokens.server'
import type { OpenedSession } from '../data/server/repository.server'
import { serverEnv } from '#/server/env'
import { clientIp } from '#/server/http/client-ip'
import type { Context } from 'hono'
import { deleteCookie, setCookie } from 'hono/cookie'
import { createRemoteJWKSet } from 'jose'

export const secure = serverEnv.appUrl.startsWith('https://')

export interface RequestMetaProps {
  context: Context
}

export function requestMeta(props: RequestMetaProps) {
  const { context } = props

  const ip = clientIp({
    request: context.req,
    headerName: serverEnv.clientIpHeader,
  })
  const userAgent = context.req.header('user-agent') ?? null

  return {
    ip,
    userAgent,
  }
}

export interface RespondWithSessionProps {
  context: Context
  opened: OpenedSession
}

/**
 * Ustawia oba ciasteczka sesji i zwraca odpowiedź bez tokenów (BFF).
 * SameSite=Strict: ciasteczka nie idą z żadnym żądaniem zaczętym na obcej stronie.
 */
export function respondWithSession(props: RespondWithSessionProps) {
  const { context, opened } = props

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

export interface ClearSessionCookiesProps {
  context: Context
}

/** Wylogowanie w tej przeglądarce: znikają oba ciasteczka sesji. */
export function clearSessionCookies(props: ClearSessionCookiesProps) {
  const { context } = props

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

export interface SafeRedirectProps {
  value: string | undefined
}

/** Tylko ścieżki w obrębie aplikacji (bez „//host”), żeby nikt nie zrobił z nas przekierowania na obcą stronę. */
export const safeRedirect = (props: SafeRedirectProps) => {
  const { value } = props

  const isLocalPath = value && /^\/(?!\/)[\w\-./?=&%#]*$/.test(value)

  const redirect = isLocalPath ? value : '/app'

  return redirect
}
