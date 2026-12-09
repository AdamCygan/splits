import { useEffect, useState } from 'react'
import { useErrorText } from '#/lib/use-error-text'
import { confirmEmailOnce } from './confirm-email'
import type { ConfirmState } from './confirm-email'

export interface ConfirmEmailViewModelProps {
  token: string | undefined
}

/** ViewModel strony /confirm-email: potwierdza token raz i zwraca stan do wyświetlenia. */
export function useConfirmEmailViewModel({
  token,
}: ConfirmEmailViewModelProps) {
  const errorText = useErrorText()
  const [state, setState] = useState<ConfirmState>(
    token ? { status: 'checking' } : { status: 'missing' },
  )

  useEffect(() => {
    if (!token) {
      return
    }

    let active = true

    void confirmEmailOnce({ token }).then((next) => {
      if (active) {
        setState(next)
      }
    })

    return () => {
      active = false
    }
  }, [token])

  const signedIn = 'signedIn' in state && state.signedIn
  const errorTextValue =
    state.status === 'failed' ? errorText(state.error) : null

  return {
    state,
    signedIn,
    errorText: errorTextValue,
  }
}

export type ConfirmEmailViewModel = ReturnType<typeof useConfirmEmailViewModel>
