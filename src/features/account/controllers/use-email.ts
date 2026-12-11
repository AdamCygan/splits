import { useState } from 'react'
import type { FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { accountApi } from '#/features/account/data/client/api'
import type { User } from '#/features/auth/data/dto'
import { useMessages } from '#/i18n/context'
import { fmt } from '#/i18n/format'
import { settingsMessages } from '#/i18n/messages/settings'
import { mutationFieldError, useDataMutation } from '#/shared/data/mutations'
import { securityQuery } from '../data/client/queries'
import {
  EMPTY_EMAIL_CHANGE,
  emailChangeInput,
  isEmail,
} from '../domain/account-forms'
import type { EmailChangeDraft } from '../domain/account-forms'
import { accountKeys } from '#/features/account/data/client/query-keys'

export interface EmailViewModelProps {
  user: User
}

/**
 * ViewModel adresu e-mail: stan potwierdzenia, oczekująca zmiana (z anulowaniem),
 * ponowne wysłanie linku i okno zmiany adresu (hasło i kod 2FA, jeśli konto je ma).
 */
export function useEmailViewModel(props: EmailViewModelProps) {
  const { user } = props

  const messages = useMessages({ dictionary: settingsMessages }).security
  const security = useQuery(securityQuery).data
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<EmailChangeDraft>(EMPTY_EMAIL_CHANGE)
  const [submitted, setSubmitted] = useState(false)

  const resend = useDataMutation({
    callback: () => accountApi.resendVerification(),
    options: {
      invalidate: [],
      success: fmt({
        template: messages.resent,
        variables: { email: user.email },
      }),
    },
  })
  const cancel = useDataMutation({
    callback: () => accountApi.cancelEmailChange(),
    options: {
      invalidate: [accountKeys.security],
      success: messages.pendingCanceled,
    },
  })
  const change = useDataMutation({
    callback: (input: EmailChangeDraft) =>
      accountApi.changeEmail(emailChangeInput({ draft: input })),
    options: {
      invalidate: [accountKeys.security],
      success: (_result, input) =>
        fmt({
          template: messages.emailSent,
          variables: { email: input.email.trim() },
        }),
      onSuccess: () => close(),
    },
  })
  const emailValid = isEmail({ email: draft.email })

  function close() {
    setOpen(false)
    setDraft(EMPTY_EMAIL_CHANGE)
    setSubmitted(false)
    change.reset()
  }

  const verified = security?.emailVerified ?? user.emailVerified
  const pendingEmail = security?.pendingEmail ?? null
  const needsPassword = security?.hasPassword ?? user.hasPassword
  const needsCode = security?.twoFactor ?? false
  const openChange = () => setOpen(true)
  const update = (patch: Partial<EmailChangeDraft>) =>
    setDraft((currentDraft) => ({ ...currentDraft, ...patch }))

  const submit = (formEvent: FormEvent) => {
    formEvent.preventDefault()
    setSubmitted(true)

    if (emailValid) {
      change.mutate(draft)
    }
  }

  const resendValue = () => resend.mutate(undefined)
  const cancelPending = () => cancel.mutate(undefined)

  const email = submitted
    ? emailValid
      ? mutationFieldError({ error: change.error, field: 'email' })
      : messages.emailError
    : null

  return {
    email: user.email,
    verified,
    pendingEmail,
    needsPassword,
    needsCode,
    open,
    draft,
    sending: change.isPending,
    resending: resend.isPending,
    canceling: cancel.isPending,
    errors: {
      email,
      password: mutationFieldError({ error: change.error, field: 'password' }),
      code: mutationFieldError({ error: change.error, field: 'code' }),
    },
    // akcje
    openChange,
    close,
    update,
    submit,
    resend: resendValue,
    cancelPending,
  }
}

export type EmailViewModel = ReturnType<typeof useEmailViewModel>
