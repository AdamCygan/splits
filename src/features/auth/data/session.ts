import { useSyncExternalStore } from 'react'
import { authApi } from './api'
import type { AuthSession, User } from '#/features/auth/data/dto'
import { identify, resetAnalytics } from '#/integrations/posthog/analytics'
import { setSessionGuard } from '#/lib/api-client'
import { ErrorCode } from '#/shared/domain/error-code'

/**
 * Sesja po stronie przeglądarki (wzorzec BFF):
 *  - access token (15 min) i refresh token (30 dni) są tylko w ciasteczkach httpOnly,
 *    więc ani kod strony, ani zakładka Network ich nie pokazują,
 *  - tu pamiętamy tylko konto i to, kiedy access token wygaśnie,
 *  - sesję odnawiamy chwilę przed wygaśnięciem, przy pierwszym żądaniu po przerwie,
 *    a 401 zostaje tylko jako zapas (np. zegar komputera przestawiony w trakcie).
 */
let currentUser: User | null = null
/** Chwila według zegara tej przeglądarki, po której access token już nie działa. */
let accessExpiresAt = 0
let refreshing: Promise<boolean> | null = null
const userListeners = new Set<() => void>()
const expiredListeners = new Set<() => void>()

/**
 * Znacznik w localStorage (bez żadnych danych sesji): ta przeglądarka ma zalogowane konto.
 * Strona publiczna pyta serwer o sesję tylko wtedy, więc anonimowi goście nie wysyłają nic.
 */
const SIGNED_IN_KEY = 'tb-signed-in'

interface RememberSignedInProps {
  isSignedIn: boolean
}

function rememberSignedIn(props: RememberSignedInProps) {
  const { isSignedIn } = props

  try {
    if (isSignedIn) {
      localStorage.setItem(SIGNED_IN_KEY, '1')
    } else {
      localStorage.removeItem(SIGNED_IN_KEY)
    }
  } catch {
    // Pamięć niedostępna (tryb prywatny): strona publiczna pokaże po prostu „Zaloguj się”.
  }
}

/** Czy ta przeglądarka była ostatnio zalogowana (wtedy warto sprawdzić sesję). */
export function wasSignedInHere() {
  try {
    return localStorage.getItem(SIGNED_IN_KEY) === '1'
  } catch {
    return false
  }
}

/** Zapas przed wygaśnięciem: żądanie wysłane tuż przed końcem nie może dojść już po nim. */
const REFRESH_MARGIN_MS = 60_000

export interface OnSessionExpiredProps {
  listener: () => void
}

/**
 * Sesja wygasła w trakcie pracy (serwer odrzucił odnowienie, a użytkownik był
 * zalogowany). Panel na to wraca na logowanie z komunikatem i adresem tej strony.
 */
export function onSessionExpired(props: OnSessionExpiredProps) {
  const { listener } = props

  expiredListeners.add(listener)

  return () => {
    expiredListeners.delete(listener)
  }
}

function notify() {
  userListeners.forEach((listener) => listener())
}

export interface StartSessionProps {
  auth: AuthSession
}

export function startSession(props: StartSessionProps) {
  const { auth } = props

  currentUser = auth.user
  // Liczone od teraz, a nie z expiresAt: zegar komputera może się różnić od serwera.
  accessExpiresAt = Date.now() + auth.expiresIn * 1000
  rememberSignedIn({ isSignedIn: true })
  identify({ userId: auth.user.id, properties: { plan: auth.user.plan } })
  notify()
}

export interface SetCurrentUserProps {
  user: User
}

export function setCurrentUser(props: SetCurrentUserProps) {
  const { user } = props

  currentUser = user
  notify()
}

export function clearSession() {
  currentUser = null
  accessExpiresAt = 0
  rememberSignedIn({ isSignedIn: false })
  resetAnalytics()
  notify()
}

export const getCurrentUser = () => currentUser

/** Jedno odnowienie naraz, nawet gdy kilka zapytań potrzebuje go równocześnie. */
export function refreshSession(): Promise<boolean> {
  refreshing ??= authApi
    .restore()
    .then((result) => {
      if (result.ok) {
        startSession({ auth: result.value })

        return true
      }

      // Brak sieci albo awaria serwera to nie koniec sesji: spróbujemy przy następnym żądaniu.
      const isRejected = result.error.code === ErrorCode.Unauthorized
      if (!isRejected) {
        return false
      }

      const wasSignedIn = currentUser !== null

      clearSession()

      if (wasSignedIn) {
        expiredListeners.forEach((listener) => listener())
      }

      return false
    })
    .finally(() => {
      refreshing = null
    })

  return refreshing
}

/** Przed żądaniem do API: odnawia sesję, jeśli access token wygasł albo zaraz wygaśnie. */
async function keepSessionFresh() {
  const isSignedIn = currentUser !== null
  const isAboutToExpire = Date.now() > accessExpiresAt - REFRESH_MARGIN_MS
  const needsRefresh = isSignedIn && isAboutToExpire
  if (needsRefresh) {
    await refreshSession()
  }
}

/** Dla beforeLoad chronionych tras: true = użytkownik zalogowany. */
export async function ensureSession(): Promise<boolean> {
  if (currentUser) {
    return true
  }

  return refreshSession()
}

export async function signOut() {
  await authApi.logout()
  clearSession()
}

setSessionGuard({
  guard: {
    beforeRequest: keepSessionFresh,
    onUnauthorized: refreshSession,
  },
})

function subscribe(listener: () => void) {
  userListeners.add(listener)

  return () => {
    userListeners.delete(listener)
  }
}

export function useCurrentUser(): User | null {
  return useSyncExternalStore(
    subscribe,
    () => currentUser,
    () => null,
  )
}
