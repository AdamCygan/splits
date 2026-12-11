import { useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { accountApi } from '#/features/account/data/client/api'
import type { User } from '#/features/auth/data/dto'
import { clearSession } from '#/features/auth/data/client/session'
import { useMessages } from '#/i18n/context'
import { fmt } from '#/i18n/format'
import { settingsMessages } from '#/i18n/messages/settings'
import { mutationFieldError, useDataMutation } from '#/shared/data/mutations'
import { isDeleteCode, normalizeDeleteCode } from '../domain/account-forms'

export interface DeleteAccountViewModelProps {
  user: User
}

/**
 * ViewModel usuwania konta w dwóch krokach: kod na adres konta, potem ten kod w oknie.
 * Działa tak samo dla kont z hasłem i z samym Google.
 */
export function useDeleteAccountViewModel(props: DeleteAccountViewModelProps) {
  const { user } = props

  const messages = useMessages({ dictionary: settingsMessages }).account
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [codeSent, setCodeSent] = useState(false)
  const [code, setCode] = useState('')
  const [submitted, setSubmitted] = useState(false)

  const send = useDataMutation({
    callback: () => accountApi.sendDeleteCode(),
    options: {
      invalidate: [],
      success: () => {
        const messageTemplate = codeSent
          ? messages.codeResent
          : messages.codeSent

        return fmt({
          template: messageTemplate,
          variables: {
            email: user.email,
          },
        })
      },
      onSuccess: () => setCodeSent(true),
    },
  })
  const remove = useDataMutation({
    callback: (value: string) => accountApi.deleteAccount(value),
    options: {
      invalidate: [],
      onSuccess: () => {
        clearSession()
        void navigate({ to: '/' })
      },
    },
  })
  const valid = isDeleteCode({ code })

  const close = () => {
    setOpen(false)
    setCodeSent(false)
    setCode('')
    setSubmitted(false)
    send.reset()
    remove.reset()
  }

  const codeError = submitted
    ? valid
      ? mutationFieldError({ error: remove.error, field: 'code' })
      : messages.codeError
    : null
  const openDialog = () => setOpen(true)
  const sendCode = () => send.mutate(undefined)
  const setCodeValue = (raw: string) => setCode(normalizeDeleteCode({ raw }))

  const submit = (formEvent: FormEvent) => {
    formEvent.preventDefault()
    setSubmitted(true)

    if (valid) {
      remove.mutate(code)
    }
  }

  return {
    email: user.email,
    open,
    codeSent,
    code,
    sending: send.isPending,
    deleting: remove.isPending,
    codeError,
    // akcje
    openDialog,
    close,
    sendCode,
    setCode: setCodeValue,
    submit,
  }
}

export type DeleteAccountViewModel = ReturnType<
  typeof useDeleteAccountViewModel
>
