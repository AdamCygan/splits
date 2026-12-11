import { useCallback } from 'react'
import { toast } from 'sonner'
import { failureOf } from '#/lib/api-client'
import type { ApiFailure } from '#/lib/api-client'
import { useErrorText } from '#/lib/use-error-text'
import { ErrorCode } from '#/shared/domain/error-code'
import { ErrorReason } from '#/shared/domain/error-reason'

interface IsHandledElsewhereProps {
  failure: ApiFailure
}

type FailureCheck = (props: IsHandledElsewhereProps) => boolean

/** Formularz pokazuje błąd pod polem. */
const hasFieldErrors: FailureCheck = ({ failure }) =>
  Object.keys(failure.fieldErrors).length > 0

/**
 * Rejestr: kod błędu → czy pokazuje go ktoś inny niż toast. Kod spoza rejestru idzie do toastu.
 * Koniec sesji obsługuje session.ts (odnowienie albo logowanie z komunikatem).
 */
const handledElsewhere: Partial<Record<ErrorCode, FailureCheck>> = {
  [ErrorCode.Unauthorized]: ({ failure }) =>
    failure.reason === ErrorReason.AuthNoSession,
  [ErrorCode.Validation]: hasFieldErrors,
  [ErrorCode.Conflict]: hasFieldErrors,
}

/** Błąd, który pokazuje ktoś inny niż toast: sesja, formularz pod polem. */
function isHandledElsewhere(props: IsHandledElsewhereProps) {
  const { failure } = props

  const check = handledElsewhere[failure.code]

  const isHandled = check ? check({ failure }) : false

  return isHandled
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
