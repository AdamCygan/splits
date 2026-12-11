import { authApi } from '../data/api'
import type { ApiFailure } from '#/lib/api-client'
import { refreshSession } from '../data/session'

export interface MissingConfirmState {
  status: 'missing'
}

export interface CheckingConfirmState {
  status: 'checking'
}

export interface ConfirmedState {
  status: 'verified' | 'changed'
  signedIn: boolean
}

export interface FailedConfirmState {
  status: 'failed'
  error: ApiFailure
  signedIn: boolean
}

export type ConfirmState =
  | MissingConfirmState
  | CheckingConfirmState
  | ConfirmedState
  | FailedConfirmState

const attempts = new Map<string, Promise<ConfirmState>>()

interface ConfirmProps {
  token: string
}

async function confirm(props: ConfirmProps): Promise<ConfirmState> {
  const { token } = props

  const result = await authApi.confirmEmail(token)
  // Zalogowany użytkownik od razu widzi nowy adres i znika prośba o potwierdzenie.
  const signedIn = await refreshSession()

  const confirmState: ConfirmState = result.ok
    ? { status: result.value.kind, signedIn }
    : { status: 'failed', error: result.error, signedIn }

  return confirmState
}

export interface ConfirmEmailOnceProps {
  token: string
}

/**
 * Link jest jednorazowy: jedno wywołanie na token, także gdy strona zamontuje się
 * dwa razy (StrictMode, powrót wstecz). Wynik zostaje w pamięci karty.
 */
export function confirmEmailOnce(
  props: ConfirmEmailOnceProps,
): Promise<ConfirmState> {
  const { token } = props

  const pending = attempts.get(token) ?? confirm({ token })

  attempts.set(token, pending)

  return pending
}
