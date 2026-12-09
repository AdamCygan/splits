import { Link } from '@tanstack/react-router'
import { AccountMenu } from '#/components/layout/account-menu'
import { Button } from '#/components/ui/button'
import { useSiteSession } from '#/features/auth/controllers/use-site-session'
import { useMessages } from '#/i18n/context'
import { commonMessages } from '#/i18n/messages/common'

/**
 * Prawa strona paska strony publicznej: gość widzi „Zaloguj się” i „Załóż konto”, a zalogowany
 * „Otwórz aplikację” i to samo menu konta co w panelu (na telefonie jako okno od dołu).
 */
export function SiteAccount() {
  const messages = useMessages({ dictionary: commonMessages })
  const { user, signOut } = useSiteSession()

  if (user) {
    return (
      <div className="ml-auto flex items-center gap-1.5 md:ml-0">
        <Button
          className="bg-[var(--brand)] text-white hover:bg-[var(--brand-strong)] max-[359px]:px-3"
          asChild
        >
          <Link to="/app">{messages.nav.openApp}</Link>
        </Button>
        <AccountMenu
          user={user}
          compact
          showPreferences={false}
          showOpenApp
          onSignOut={signOut}
        />
      </div>
    )
  }

  return (
    // Przy 320 px (WCAG 1.4.10) przyciski mieszczą się obok logo bez przewijania w bok.
    <div className="ml-auto flex items-center gap-1 min-[360px]:gap-1.5 md:ml-0">
      <Button variant="ghost" className="max-[359px]:px-2.5" asChild>
        <Link to="/login">{messages.nav.login}</Link>
      </Button>
      <Button
        className="bg-[var(--brand)] text-white hover:bg-[var(--brand-strong)] max-[359px]:px-3"
        asChild
      >
        <Link to="/register">{messages.nav.signup}</Link>
      </Button>
    </div>
  )
}
