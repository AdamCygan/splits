import { Link, Outlet, useLocation } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { useMessages } from '#/i18n/context'
import { adminMessages } from '#/i18n/messages/admin'
import { feedbackMessages } from '#/i18n/messages/feedback'
import { fmt } from '#/i18n/format'
import { adminFeedbackOpenQuery } from '#/features/feedback/data/client/queries'
import { failureOf } from '#/lib/api-client'
import { TwoFactorRequired } from './two-factor-required'
import { adminStatsQuery } from '../data/client/queries'
import { ErrorReason } from '#/shared/domain/error-reason'

/**
 * Układ panelu admina: zakładki (Użytkownicy, Zgłoszenia, Dziennik zmian) i treść. Gdy serwer wymaga
 * 2FA dla adminów (ADMIN_REQUIRE_2FA), zamiast treści wyjaśnienie, co zrobić.
 */
export function AdminLayout() {
  const messages = useMessages({ dictionary: adminMessages })
  const feedback = useMessages({ dictionary: feedbackMessages })
  const access = useQuery(adminStatsQuery)
  const openReports = useQuery(adminFeedbackOpenQuery).data?.new ?? 0
  // Strona konta należy do zakładki „Użytkownicy”.
  const onLog = useLocation({
    select: (location) => location.pathname.startsWith('/app/admin/log'),
  })
  const blocked =
    failureOf({ error: access.error })?.reason ===
    ErrorReason.AdminTwoFactorRequired
  if (blocked) {
    return <TwoFactorRequired />
  }

  const tab =
    'rounded-lg px-3 py-2 text-sm font-medium text-ink-soft hover:bg-muted hover:text-ink aria-[current=page]:bg-ink aria-[current=page]:text-surface'

  const linkAriaCurrent = onLog ? 'page' : undefined

  const hasOpenReports = openReports > 0

  return (
    <div className="mx-auto max-w-6xl">
      <nav aria-label={messages.tabs.label} className="mb-5 flex gap-1">
        <Link
          to="/app/admin"
          activeOptions={{ exact: true, includeSearch: false }}
          className={tab}
        >
          {messages.tabs.users}
        </Link>
        <Link to="/app/admin/feedback" className={tab}>
          {feedback.admin.nav}
          {hasOpenReports && (
            <span className="ml-1.5 rounded-full bg-[var(--wt-extra)] px-1.5 py-0.5 text-xs font-semibold text-white">
              <span className="sr-only">
                {fmt({
                  template: feedback.admin.newBadge,
                  variables: { count: openReports },
                })}
              </span>
              <span aria-hidden>{openReports}</span>
            </span>
          )}
        </Link>
        <Link
          to="/app/admin/log"
          aria-current={linkAriaCurrent}
          className={tab}
        >
          {messages.tabs.log}
        </Link>
      </nav>
      <Outlet />
    </div>
  )
}
