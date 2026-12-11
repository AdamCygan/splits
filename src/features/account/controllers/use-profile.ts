import { useState } from 'react'
import type { FormEvent } from 'react'
import { accountApi } from '#/features/account/data/api'
import type { ProfileInput } from '#/features/account/data/dto'
import type { User } from '#/features/auth/data/dto'
import { setCurrentUser } from '#/features/auth/data/session'
import { useMessages } from '#/i18n/context'
import { settingsMessages } from '#/i18n/messages/settings'
import { keys } from '#/shared/data/query-keys'
import { mutationFieldError, useDataMutation } from '#/shared/data/mutations'
import { useUnsavedWarning } from '#/shared/controllers/use-unsaved-warning'
import { isDisplayName } from '../domain/account-forms'

export interface ProfileViewModelProps {
  user: User
}

/** ViewModel profilu: wyświetlana nazwa z paskiem zapisu (login i e-mail tylko do odczytu). */
export function useProfileViewModel(props: ProfileViewModelProps) {
  const { user } = props

  const messages = useMessages({ dictionary: settingsMessages }).account
  const [displayName, setDisplayName] = useState(user.displayName)
  const [submitted, setSubmitted] = useState(false)
  const save = useDataMutation({
    callback: (input: ProfileInput) => accountApi.updateProfile(input),
    options: {
      invalidate: [keys.me],
      success: messages.profileSaved,
      onSuccess: (updated) => {
        setCurrentUser({ user: updated })
        setSubmitted(false)
      },
    },
  })
  const valid = isDisplayName({ name: displayName })
  const dirty = displayName !== user.displayName

  useUnsavedWarning({ dirty })

  const nameError = submitted
    ? valid
      ? mutationFieldError({ error: save.error, field: 'displayName' })
      : messages.nameError
    : null

  const submit = (formEvent: FormEvent) => {
    formEvent.preventDefault()
    setSubmitted(true)

    if (valid) {
      save.mutate({ displayName: displayName.trim() })
    }
  }

  const discard = () => {
    setDisplayName(user.displayName)
    setSubmitted(false)
  }

  return {
    user,
    displayName,
    dirty,
    saving: save.isPending,
    nameError,
    setDisplayName,
    submit,
    discard,
  }
}

export type ProfileViewModel = ReturnType<typeof useProfileViewModel>
