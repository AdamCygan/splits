import type { RegisterSearch } from '#/features/billing/domain/plans'
import { Link, createFileRoute } from '@tanstack/react-router'
import { GoogleSignIn } from '#/features/auth/views/google-sign-in'
import { RegisterForm } from '#/features/auth/views/register-form'
import {
  isBillingInterval,
  BillingInterval,
} from '#/features/billing/domain/plans'
import { useMessages } from '#/i18n/context'
import { getLocale } from '#/i18n/locale'
import { authMessages } from '#/i18n/messages/auth'
import { seo } from '#/lib/seo'
import { PlanCode } from '#/features/auth/data/dto'
import { RegisterNext } from '#/features/auth/controllers/use-register'

/** Plan Pro wybrany na stronie cennika (miesięczny albo roczny); koszyk po założeniu konta. */
const validateSearch = (search: Record<string, unknown>): RegisterSearch => {
  const { plan: rawPlan, interval: rawInterval } = search

  const isPro = rawPlan === PlanCode.Pro
  const isKnownInterval = isBillingInterval(rawInterval)

  const chosenInterval = isKnownInterval ? rawInterval : BillingInterval.Year

  const validSearch: RegisterSearch = isPro
    ? {
        plan: PlanCode.Pro,
        interval: chosenInterval,
      }
    : {}

  return validSearch
}

export const Route = createFileRoute('/_auth/register')({
  validateSearch,
  head: () => {
    const messages = authMessages[getLocale()].register

    return seo({
      title: messages.seoTitle,
      description: messages.seoDescription,
      path: '/register',
    })
  },
  component: RegisterPage,
})

function RegisterPage() {
  const { plan, interval = BillingInterval.Year } = Route.useSearch()
  const messages = useMessages({ dictionary: authMessages })
  const pro = plan === PlanCode.Pro
  const note = pro ? messages.register.planNote[interval] : null
  const checkoutUrl = `/app/checkout?interval=${interval}`

  const linkSearch = pro ? { redirect: checkoutUrl } : {}
  const registerFormNext = pro ? RegisterNext.Checkout : RegisterNext.Setup
  const googleSignInRedirectTo = pro ? checkoutUrl : undefined

  return (
    <div>
      <h1 className="type-display text-5xl">{messages.register.title}</h1>
      <p className="mt-3 mb-8 text-ink-soft">
        {messages.register.haveAccount}{' '}
        <Link
          to="/login"
          search={linkSearch}
          className="rounded-sm font-medium text-ink underline underline-offset-4"
        >
          {messages.register.logIn}
        </Link>
      </p>
      {note && (
        <p className="mb-6 rounded-lg bg-muted px-3.5 py-3 text-sm">{note}</p>
      )}
      <RegisterForm next={registerFormNext} interval={interval} />
      <div className="mt-8">
        <GoogleSignIn redirectTo={googleSignInRedirectTo} />
      </div>
    </div>
  )
}
