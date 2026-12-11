import { Link } from '@tanstack/react-router'
import { useRegister, RegisterNext } from '../controllers/use-register'
import {
  FormAlert,
  TextField,
  errorMessages,
} from '#/components/form/form-field'
import { Button } from '#/components/ui/button'
import { useMessages } from '#/i18n/context'
import { authMessages } from '#/i18n/messages/auth'
import { BillingInterval } from '#/features/billing/domain/plans'

export interface RegisterFormProps {
  next?: RegisterNext
  /** Płatność wybrana na cenniku (dla next=checkout). */
  interval?: BillingInterval
}

/** next: dokąd po założeniu konta — konfiguracja (domyślnie) albo koszyk planu Pro. */
export function RegisterForm(props: RegisterFormProps) {
  const { next = RegisterNext.Setup, interval = BillingInterval.Year } = props

  const messages = useMessages({ dictionary: authMessages })
  const { form, formError, serverErrors, clearServerError } = useRegister({
    next,
    interval,
  })

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        void form.handleSubmit()
      }}
      className="space-y-5"
    >
      {formError && <FormAlert>{formError}</FormAlert>}

      <form.Field name="username">
        {(field) => (
          <TextField
            label={messages.register.username}
            name={field.name}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            value={field.state.value}
            onBlur={field.handleBlur}
            onChange={(event) => {
              clearServerError('username')
              field.handleChange(event.target.value)
            }}
            hint={messages.register.usernameHint}
            errors={errorMessages({
              errors: [
                ...field.state.meta.errors,
                ...(serverErrors.username ?? []),
              ],
            })}
          />
        )}
      </form.Field>

      <form.Field name="email">
        {(field) => (
          <TextField
            label={messages.register.email}
            type="email"
            name={field.name}
            autoComplete="email"
            value={field.state.value}
            onBlur={field.handleBlur}
            onChange={(event) => {
              clearServerError('email')
              field.handleChange(event.target.value)
            }}
            errors={errorMessages({
              errors: [
                ...field.state.meta.errors,
                ...(serverErrors.email ?? []),
              ],
            })}
          />
        )}
      </form.Field>

      <form.Field name="password">
        {(field) => (
          <TextField
            label={messages.register.password}
            type="password"
            name={field.name}
            autoComplete="new-password"
            value={field.state.value}
            onBlur={field.handleBlur}
            onChange={(event) => {
              clearServerError('password')
              field.handleChange(event.target.value)
            }}
            hint={messages.register.passwordHint}
            errors={errorMessages({
              errors: [
                ...field.state.meta.errors,
                ...(serverErrors.password ?? []),
              ],
            })}
          />
        )}
      </form.Field>

      <form.Field name="acceptTerms">
        {(field) => {
          const errors = errorMessages({ errors: field.state.meta.errors })

          const inputAriaDescribedby = errors.length ? 'terms-error' : undefined

          const hasErrors = errors.length > 0

          return (
            <div className="space-y-1.5">
              <label className="flex items-start gap-3 text-sm">
                <input
                  type="checkbox"
                  name={field.name}
                  checked={field.state.value}
                  onChange={(event) => field.handleChange(event.target.checked)}
                  aria-invalid={errors.length > 0 || undefined}
                  aria-describedby={inputAriaDescribedby}
                  className="mt-0.5 size-4 shrink-0 accent-[var(--ink)]"
                />
                <span className="text-ink-soft">
                  <TermsText
                    template={messages.register.terms}
                    terms={messages.register.termsLink}
                    privacy={messages.register.privacyLink}
                  />
                </span>
              </label>
              {hasErrors && (
                <p id="terms-error" className="text-sm text-destructive">
                  {errors[0]}
                </p>
              )}
            </div>
          )
        }}
      </form.Field>

      <form.Subscribe selector={(formState) => formState.isSubmitting}>
        {(isSubmitting) => {
          const submitLabel = isSubmitting
            ? messages.register.submitting
            : messages.register.submit

          return (
            <Button
              type="submit"
              size="lg"
              className="h-11 w-full text-base"
              disabled={isSubmitting}
              aria-busy={isSubmitting}
            >
              {submitLabel}
            </Button>
          )
        }}
      </form.Subscribe>
    </form>
  )
}

interface TermsTextProps {
  template: string
  terms: string
  privacy: string
}

/** Zdanie zgody z linkami do regulaminu i polityki prywatności (otwierane w nowej karcie, formularz zostaje). */
function TermsText(props: TermsTextProps) {
  const { template, terms, privacy } = props

  interface LinkProps {
    to: '/terms' | '/privacy'
    label: string
  }

  const link = (props: LinkProps) => {
    const { to, label } = props

    return (
      <Link
        key={to}
        to={to}
        target="_blank"
        className="font-medium text-ink underline underline-offset-4"
      >
        {label}
      </Link>
    )
  }

  return (
    <>
      {template.split(/(\{terms\}|\{privacy\})/).map((part, index) => {
        const isTermsPart = part === '{terms}'
        const isPrivacyPart = part === '{privacy}'

        const partView = isTermsPart ? (
          link({ to: '/terms', label: terms })
        ) : isPrivacyPart ? (
          link({ to: '/privacy', label: privacy })
        ) : (
          <span key={index}>{part}</span>
        )

        return partView
      })}
    </>
  )
}
