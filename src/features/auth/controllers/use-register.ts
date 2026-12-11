import { useState } from 'react'
import { useForm } from '@tanstack/react-form'
import { useNavigate } from '@tanstack/react-router'
import type { BillingInterval } from '#/features/billing/domain/plans'
import { useI18n, useMessages } from '#/i18n/context'
import { authMessages } from '#/i18n/messages/auth'
import { track } from '#/integrations/posthog/analytics'
import { fieldErrorsOf, useErrorText } from '#/lib/use-error-text'
import { authApi } from '../data/client/api'
import { startSession } from '../data/client/session'
import { registerSchema } from '../domain/validation'
import type { RegisterForm as RegisterValues } from '../domain/validation'
import { PlanCode } from '#/features/auth/data/dto'

export type RegisterServerErrors = Partial<
  Record<keyof RegisterValues, Array<string>>
>

const defaultValues: RegisterValues = {
  username: '',
  email: '',
  password: '',
  acceptTerms: false,
}

/** Dokąd po założeniu konta: konfiguracja albo koszyk planu Pro. */
export enum RegisterNext {
  Setup = 'setup',
  Checkout = 'checkout',
}

export interface RegisterOptions {
  /** Dokąd po założeniu konta: konfiguracja albo koszyk planu Pro. */
  next: RegisterNext
  interval: BillingInterval
}

/** Rejestracja: walidacja, konto w API, sesja, zdarzenie analityki i dalszy krok. */
export function useRegister(props: RegisterOptions) {
  const { next, interval } = props

  const navigate = useNavigate()
  const messages = useMessages({ dictionary: authMessages })
  const { locale } = useI18n()
  const errorText = useErrorText()
  const [formError, setFormError] = useState<string | null>(null)
  const [serverErrors, setServerErrors] = useState<RegisterServerErrors>({})

  const form = useForm({
    defaultValues,
    validators: {
      onSubmit: registerSchema({ validationMessages: messages.validation }),
    },
    onSubmit: async ({ value }) => {
      setFormError(null)
      setServerErrors({})
      const result = await authApi.register({
        username: value.username,
        email: value.email,
        password: value.password,
        locale,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      })
      if (!result.ok) {
        const fieldErrors = fieldErrorsOf({ failure: result.error })

        setServerErrors(fieldErrors)
        const isValid = Object.keys(fieldErrors).length === 0
        if (isValid) {
          setFormError(errorText(result.error))
        }

        return
      }

      startSession({ auth: result.value })
      const isCheckoutNext = next === RegisterNext.Checkout

      const plan = isCheckoutNext ? `pro_${interval}` : PlanCode.Free

      track({
        event: 'signup_completed',
        properties: {
          plan,
          locale,
        },
      })
      // Wybrany na cenniku Pro: po założeniu konta od razu koszyk.
      const nextPage = isCheckoutNext
        ? navigate({ to: '/app/checkout', search: { interval } })
        : navigate({ to: '/app/settings' })

      await nextPage
    },
  })

  const clearServerError = (name: keyof RegisterValues) =>
    setServerErrors(({ [name]: _removed, ...rest }) => rest)

  return { form, formError, serverErrors, clearServerError }
}
