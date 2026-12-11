import { Link, createFileRoute } from '@tanstack/react-router'
import { FormAlert } from '#/components/form/form-field'
import { GoogleSignIn } from '#/features/auth/views/google-sign-in'
import { LoginForm } from '#/features/auth/views/login-form'
import { useMessages } from '#/i18n/context'
import { getLocale } from '#/i18n/locale'
import { authMessages } from '#/i18n/messages/auth'
import { errorMessages } from '#/i18n/messages/errors'
import { seo } from '#/lib/seo'
import { ErrorReason } from '#/shared/domain/error-reason'

/** Błąd logowania przekazany w adresie po powrocie z Google. */
export enum LoginError {
  Google = 'google',
  GoogleUnavailable = 'google_unavailable',
  Disabled = 'disabled',
}

const LOGIN_ERRORS: ReadonlyArray<string> = Object.values(LoginError)

const isLoginError = (value: string): value is LoginError =>
  LOGIN_ERRORS.includes(value)

interface LoginSearch {
  redirect?: string
  error?: LoginError
  /** Po ustawieniu nowego hasła z linku w e-mailu. */
  reset?: boolean
  /** Sesja wygasła w trakcie pracy w panelu. */
  expired?: boolean
}

/**
 * Dokąd wrócić po zalogowaniu — tylko ścieżki wewnątrz /app (ochrona przed open redirect).
 * Bez Zod: walidacja search params trafia do głównego bundla, a ten ma być lekki.
 */
const validateSearch = (search: Record<string, unknown>): LoginSearch => {
  const {
    redirect: rawRedirect,
    error: rawError,
    reset: rawReset,
    expired: rawExpired,
  } = search

  const value = rawRedirect
  const isKnownError = typeof rawError === 'string' && isLoginError(rawError)

  const error = isKnownError ? rawError : undefined

  const isAppPath = typeof value === 'string' && /^\/app(\/|$|\?)/.test(value)

  const optionalRedirect = isAppPath ? { redirect: value } : {}
  const optionalError = error ? { error } : {}
  const wasReset = rawReset === true || rawReset === 'true'

  const optionalReset = wasReset ? { reset: true } : {}
  const hasExpired = rawExpired === true || rawExpired === 'true'

  const optionalExpired = hasExpired ? { expired: true } : {}

  return {
    ...optionalRedirect,
    ...optionalError,
    ...optionalReset,
    ...optionalExpired,
  }
}

export const Route = createFileRoute('/_auth/login')({
  validateSearch,
  head: () =>
    seo({
      title: authMessages[getLocale()].login.seoTitle,
      path: '/login',
      noindex: true,
    }),
  component: LoginPage,
})

function LoginPage() {
  const { redirect, error, reset, expired } = Route.useSearch()
  const messages = useMessages({ dictionary: authMessages })
  const errors = useMessages({ dictionary: errorMessages })

  const isDisabled = error === LoginError.Disabled
  const isGoogle = error === LoginError.Google

  const disabledText = isDisabled
    ? errors[ErrorReason.AuthAccountDisabled]
    : isGoogle
      ? messages.googleError
      : messages.googleUnavailable

  return (
    <div>
      <h1 className="type-display text-5xl">{messages.login.title}</h1>
      <p className="mt-3 mb-8 text-ink-soft">
        {messages.login.noAccount}{' '}
        <Link
          to="/register"
          className="rounded-sm font-medium text-ink underline underline-offset-4"
        >
          {messages.login.createOne}
        </Link>
      </p>
      {expired && (
        <p
          role="status"
          className="mb-6 rounded-lg border border-line bg-surface px-3.5 py-3 text-sm"
        >
          {messages.login.expired}
        </p>
      )}
      {reset && (
        <p
          role="status"
          className="mb-6 rounded-lg border border-line bg-surface px-3.5 py-3 text-sm"
        >
          {messages.reset.done}
        </p>
      )}
      {error && (
        <div className="mb-6">
          <FormAlert>{disabledText}</FormAlert>
        </div>
      )}
      <LoginForm redirectTo={redirect} />
      <div className="mt-8">
        <GoogleSignIn redirectTo={redirect} />
      </div>
    </div>
  )
}
