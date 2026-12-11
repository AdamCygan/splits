import { authApi } from '../data/client/api'
import type { ApiFailure } from '#/lib/api-client'
import { refreshSession } from '../data/client/session'
import type { EmailConfirmationKind } from '#/features/auth/data/dto'

/** Stan potwierdzania adresu poza samym wynikiem (EmailConfirmationKind). */
export enum ConfirmEmailStatus {
  Missing = 'missing',
  Checking = 'checking',
  Failed = 'failed',
}

export interface MissingConfirmState {
  status: ConfirmEmailStatus.Missing
}

export interface CheckingConfirmState {
  status: ConfirmEmailStatus.Checking
}

export interface ConfirmedState {
  status: EmailConfirmationKind.Verified | EmailConfirmationKind.Changed
  signedIn: boolean
}

export interface FailedConfirmState {
  status: ConfirmEmailStatus.Failed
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
    : { status: ConfirmEmailStatus.Failed, error: result.error, signedIn }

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
