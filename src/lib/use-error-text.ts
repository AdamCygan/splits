import { useCallback } from 'react'
import { useMessages } from '#/i18n/context'
import { errorMessages } from '#/i18n/messages/errors'
import type { ErrorReason } from '#/i18n/messages/errors'
import { ErrorCode } from '#/shared/domain/error-code'
import type { ApiFailure } from './api-client'

/** Komunikat dla rodzaju błędu, gdy serwer nie podał znanego powodu. */
const fallbackReason = {
  [ErrorCode.Validation]: 'validation.invalid',
  [ErrorCode.Unauthorized]: 'auth.no_session',
  [ErrorCode.Forbidden]: 'auth.forbidden',
  [ErrorCode.NotFound]: 'not_found',
  [ErrorCode.Conflict]: 'validation.invalid',
  [ErrorCode.PayloadTooLarge]: 'validation.too_large',
  [ErrorCode.RateLimited]: 'auth.too_many_attempts',
  [ErrorCode.Server]: 'server.unexpected',
  [ErrorCode.UpstreamFailed]: 'server.unexpected',
  [ErrorCode.Unavailable]: 'server.unexpected',
  [ErrorCode.Network]: 'network.unreachable',
  [ErrorCode.InvalidResponse]: 'response.invalid',
} as const satisfies Record<ErrorCode, ErrorReason>

/**
 * Komunikat błędu w języku użytkownika: znany powód → tłumaczenie, nieznany → tekst z serwera,
 * a bez niego → ogólny komunikat dla rodzaju błędu.
 */
export function useErrorText() {
  const messages = useMessages({ dictionary: errorMessages })

  return useCallback(
    (failure: ApiFailure) => {
      const reason = failure.reason ?? fallbackReason[failure.code]
      const hasOnlyServerText = failure.reason === null && failure.message
      if (hasOnlyServerText) {
        return failure.message
      }

      return messages[reason]
    },
    [messages],
  )
}

export interface FieldErrorsOfProps {
  failure: ApiFailure
}

/** Błędy pól z API (klucze camelCase lub PascalCase) → mapa nazw pól formularza. */
export function fieldErrorsOf(
  props: FieldErrorsOfProps,
): Record<string, Array<string>> {
  const { failure } = props

  const out: Record<string, Array<string>> = {}

  for (const [key, messages] of Object.entries(failure.fieldErrors)) {
    out[key.charAt(0).toLowerCase() + key.slice(1)] = messages
  }

  return out
}
