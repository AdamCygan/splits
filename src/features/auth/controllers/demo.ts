import { authApi } from '../data/client/api'
import type { Locale } from '#/i18n/config'
import { track } from '#/integrations/posthog/analytics'
import type { ApiFailure } from '#/lib/api-client'
import {
  ensureSession,
  getCurrentUser,
  startSession,
} from '../data/client/session'

let starting: Promise<ApiFailure | null> | null = null

interface OpenDemoProps {
  locale: Locale
}

/** Zakłada konto demo, chyba że ktoś już jest zalogowany. Zwraca błąd albo null. */
async function openDemo(props: OpenDemoProps): Promise<ApiFailure | null> {
  const { locale } = props

  const hasSession = getCurrentUser() ?? (await ensureSession())
  if (hasSession) {
    return null
  }

  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const result = await authApi.demo({ locale, timezone })
  if (!result.ok) {
    return result.error
  }

  startSession({ auth: result.value })
  track({ event: 'demo_started', properties: { locale } })

  return null
}

export interface StartDemoProps {
  locale: Locale
}

/**
 * Otwiera demo: nowe konto z przykładowymi danymi (bez rejestracji).
 * Kto jest już zalogowany (także w trwającym demo), zostaje na swoim koncie.
 * Jedno wywołanie naraz, nawet gdy komponent zamontuje się dwa razy.
 */
export function startDemo(props: StartDemoProps): Promise<ApiFailure | null> {
  const { locale } = props

  starting ??= openDemo({ locale }).finally(() => {
    starting = null
  })

  return starting
}
