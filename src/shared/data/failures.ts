import { useCallback } from 'react'
import { toast } from 'sonner'
import { failureOf } from '#/lib/api-client'
import type { ApiFailure } from '#/lib/api-client'
import { useErrorText } from '#/lib/use-error-text'
import { ErrorCode } from '#/shared/domain/error-code'

interface IsHandledElsewhereProps {
  failure: ApiFailure
}

/** Błąd, który pokazuje ktoś inny niż toast: sesja, formularz pod polem. */
function isHandledElsewhere({ failure }: IsHandledElsewhereProps) {
  switch (failure.code) {
    case ErrorCode.Unauthorized:
      // Koniec sesji: odnowienie albo przejście na logowanie z komunikatem (session.ts).
      return failure.reason === 'auth.no_session'
    case ErrorCode.Validation:
    case ErrorCode.Conflict:
      // Formularz pokazuje błąd pod polem.
      return Object.keys(failure.fieldErrors).length > 0
    default:
      return false
  }
}

/**
 * Jedno miejsce, które decyduje, co użytkownik zobaczy przy nieudanej akcji:
 * mutacje i akcje płatności przekazują tu każdy błąd, zamiast sprawdzać kody same.
 */
export function useFailureHandler() {
  const errorText = useErrorText()

  return useCallback(
    (error: unknown) => {
      const failure = failureOf({ error })
      if (!failure) {
        toast.error(String(error))

        return
      }

      const isQuiet = isHandledElsewhere({ failure })
      if (isQuiet) {
        return
      }

      toast.error(errorText(failure))
    },
    [errorText],
  )
}
