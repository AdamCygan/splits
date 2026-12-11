import { useEffect, useState } from 'react'
import { useErrorText } from '#/lib/use-error-text'
import { confirmEmailOnce } from './confirm-email'
import type { ConfirmState } from './confirm-email'
import { ConfirmEmailStatus } from '#/features/auth/controllers/confirm-email'

export interface ConfirmEmailViewModelProps {
  token: string | undefined
}

/** ViewModel strony /confirm-email: potwierdza token raz i zwraca stan do wyświetlenia. */
export function useConfirmEmailViewModel(props: ConfirmEmailViewModelProps) {
  const { token } = props

  const errorText = useErrorText()
  const initialState: ConfirmState = token
    ? { status: ConfirmEmailStatus.Checking }
    : { status: ConfirmEmailStatus.Missing }

  const [state, setState] = useState<ConfirmState>(initialState)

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
  const isFailed = state.status === ConfirmEmailStatus.Failed

  const errorTextValue = isFailed ? errorText(state.error) : null

  return {
    state,
    signedIn,
    errorText: errorTextValue,
  }
}

export type ConfirmEmailViewModel = ReturnType<typeof useConfirmEmailViewModel>
