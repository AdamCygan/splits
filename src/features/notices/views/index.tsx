import { CreditCard, MailWarning } from 'lucide-react'
import type { ReactNode } from 'react'
import type { User } from '#/features/auth/data/dto'
import { useMessages } from '#/i18n/context'
import { fmt } from '#/i18n/format'
import { panelMessages } from '#/i18n/messages/panel'
import { cn } from '#/lib/utils'
import { useAccountNoticesViewModel } from '../controllers/use-account-notices'
import { AccountNotice } from '#/features/notices/domain/notices'

/** Waga komunikatu konta. */
export enum NoticeTone {
  Danger = 'danger',
  Warn = 'warn',
}

export interface AccountNoticesProps {
  user: User
}

/** Paski nad treścią panelu: nieudana płatność i niepotwierdzony adres e-mail. */
export function AccountNotices(props: AccountNoticesProps) {
  const { user } = props

  const messages = useMessages({ dictionary: panelMessages }).notices
  const viewModel = useAccountNoticesViewModel({ user })
  const hasNoNotices = viewModel.notices.length === 0
  if (hasNoNotices) {
    return null
  }

  return (
    <section aria-label={messages.label}>
      {viewModel.notices.map((notice) => {
        const isPastDueNotice = notice === AccountNotice.PastDue
        const hasResendingOrHasResent = viewModel.resending || viewModel.resent

        const noticeAction = viewModel.opening
          ? messages.opening
          : messages.updatePayment

        const noticeView = isPastDueNotice ? (
          <Notice
            key={notice}
            tone={NoticeTone.Danger}
            icon={<CreditCard aria-hidden className="size-4 shrink-0" />}
            text={messages.pastDue}
            action={noticeAction}
            busy={viewModel.opening}
            onAction={viewModel.updatePayment}
          />
        ) : (
          <Notice
            key={notice}
            tone={NoticeTone.Warn}
            icon={<MailWarning aria-hidden className="size-4 shrink-0" />}
            text={fmt({
              template: messages.unverified,
              variables: { email: viewModel.email },
            })}
            action={messages.resend}
            busy={hasResendingOrHasResent}
            onAction={viewModel.resend}
          />
        )

        return noticeView
      })}
    </section>
  )
}

interface NoticeProps {
  tone: NoticeTone.Danger | NoticeTone.Warn
  icon: ReactNode
  text: string
  action: string
  busy: boolean
  onAction: () => void
}

function Notice(props: NoticeProps) {
  const { tone, icon, text, action, busy, onAction } = props

  const isDanger = tone === NoticeTone.Danger

  const dangerClasses = isDanger
    ? 'border-destructive/30 bg-destructive/10'
    : 'border-line bg-muted'

  return (
    <div
      className={cn(
        'flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 border-b px-4 py-2.5 text-center text-sm',
        dangerClasses,
      )}
    >
      <p className="flex items-center gap-2">
        {icon}
        {text}
      </p>
      <button
        type="button"
        disabled={busy}
        aria-busy={busy}
        onClick={onAction}
        className="rounded-md border border-line bg-surface px-3 py-1 font-semibold hover:bg-muted disabled:opacity-60"
      >
        {action}
      </button>
    </div>
  )
}
