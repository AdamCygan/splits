import { Link } from '@tanstack/react-router'
import { CircleCheck } from 'lucide-react'
import { FormAlert } from '#/components/form/form-field'
import { buttonVariants } from '#/components/ui/button'
import { useMessages } from '#/i18n/context'
import { authMessages } from '#/i18n/messages/auth'
import { cn } from '#/lib/utils'
import { useConfirmEmailViewModel } from '../../controllers/use-confirm-email'
import type { ConfirmEmailViewModel } from '../../controllers/use-confirm-email'
import { EmailConfirmationKind } from '#/features/auth/data/dto'
import { ConfirmEmailStatus } from '#/features/auth/controllers/confirm-email'

export interface ConfirmEmailPageProps {
  token: string | undefined
}

/**
 * Strona z linku w e-mailu: potwierdzenie adresu po rejestracji albo nowego adresu po
 * zmianie w ustawieniach. Działa też bez logowania (link otwarty na innym urządzeniu).
 */
export function ConfirmEmailPage(props: ConfirmEmailPageProps) {
  const { token } = props

  const messages = useMessages({ dictionary: authMessages }).confirmEmail
  const viewModel = useConfirmEmailViewModel({ token })
  const { state } = viewModel

  const isChecking = state.status === ConfirmEmailStatus.Checking
  if (isChecking) {
    return (
      <div role="status" aria-live="polite">
        <h1 className="type-display text-5xl">{messages.checking}</h1>
      </div>
    )
  }

  const isConfirmed =
    state.status === EmailConfirmationKind.Verified ||
    state.status === EmailConfirmationKind.Changed
  if (isConfirmed) {
    const isVerified = state.status === EmailConfirmationKind.Verified

    const shownChangedTitle = isVerified
      ? messages.verifiedTitle
      : messages.changedTitle
    const shownChangedText = isVerified
      ? messages.verifiedText
      : messages.changedText

    return (
      <div role="status">
        <CircleCheck aria-hidden className="mb-4 size-10 text-ok" />
        <h1 className="type-display text-5xl">{shownChangedTitle}</h1>
        <p className="mt-3 text-ink-soft">{shownChangedText}</p>
        <NextStep viewModel={viewModel} />
      </div>
    )
  }

  return (
    <div>
      <h1 className="type-display text-5xl">{messages.failedTitle}</h1>
      <div className="mt-6">
        <FormAlert>{viewModel.errorText ?? messages.missing}</FormAlert>
      </div>
      <NextStep viewModel={viewModel} failed />
    </div>
  )
}

interface NextStepProps {
  viewModel: ConfirmEmailViewModel
  failed?: boolean
}

/** Dalej: do aplikacji (albo do ustawień po nowy link), a bez sesji do logowania. */
function NextStep(props: NextStepProps) {
  const { viewModel, failed = false } = props

  const messages = useMessages({ dictionary: authMessages }).confirmEmail
  const className = cn(buttonVariants({ size: 'lg' }), 'mt-8 h-11 text-base')
  if (!viewModel.signedIn) {
    return (
      <Link to="/login" className={className}>
        {messages.logIn}
      </Link>
    )
  }

  const content = failed ? (
    <Link to="/app/settings/account" className={className}>
      {messages.toAccount}
    </Link>
  ) : (
    <Link to="/app" className={className}>
      {messages.openApp}
    </Link>
  )

  return content
}
