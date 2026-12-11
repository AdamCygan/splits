import { useState } from 'react'
import type { FormEvent } from 'react'
import { accountApi } from '#/features/account/data/client/api'
import { passwordSchema } from '#/features/auth/domain/validation'
import { useMessages } from '#/i18n/context'
import { authMessages } from '#/i18n/messages/auth'
import { settingsMessages } from '#/i18n/messages/settings'
import { mutationFieldError, useDataMutation } from '#/shared/data/mutations'

const EMPTY = { current: '', next: '', confirm: '' }

export interface PasswordViewModelProps {
  hasPassword: boolean
}

export interface ShownProps {
  error: string | null
}

/**
 * ViewModel zmiany hasła. Konto założone przez Google nie ma hasła: pierwsze hasło
 * ustawia się bez podawania obecnego.
 */
export function usePasswordViewModel(props: PasswordViewModelProps) {
  const { hasPassword } = props

  const messages = useMessages({ dictionary: settingsMessages }).account
  const copy = useMessages({ dictionary: authMessages }).validation
  const [draft, setDraft] = useState(EMPTY)
  const [submitted, setSubmitted] = useState(false)
  const save = useDataMutation({
    callback: accountApi.changePassword,
    options: {
      invalidate: [],
      success: messages.passwordSaved,
      onSuccess: () => {
        setDraft(EMPTY)
        setSubmitted(false)
      },
    },
  })
  const hasCurrentOrNotHasPassword = draft.current || !hasPassword

  const current = hasCurrentOrNotHasPassword
    ? mutationFieldError({ error: save.error, field: 'currentPassword' })
    : copy.passwordRequired
  const passwordsMatch = draft.confirm === draft.next

  const confirm = passwordsMatch ? null : messages.confirmError

  const errors = {
    current,
    next:
      passwordSchema({ validationMessages: copy }).safeParse(draft.next).error
        ?.issues[0]?.message ?? null,
    confirm,
  }

  const shown = (props: ShownProps) => {
    const { error } = props

    const visibleError = submitted ? error : null

    return visibleError
  }

  const update = (patch: Partial<typeof EMPTY>) =>
    setDraft((previousDraft) => ({ ...previousDraft, ...patch }))

  const submit = (formEvent: FormEvent) => {
    formEvent.preventDefault()
    setSubmitted(true)
    const canSubmit =
      (draft.current || !hasPassword) && !errors.next && !errors.confirm
    if (canSubmit) {
      save.mutate({ currentPassword: draft.current, newPassword: draft.next })
    }
  }

  return {
    hasPassword,
    draft,
    saving: save.isPending,
    errors: {
      current: shown({ error: errors.current }),
      next: shown({ error: errors.next }),
      confirm: shown({ error: errors.confirm }),
    },
    update,
    submit,
  }
}
