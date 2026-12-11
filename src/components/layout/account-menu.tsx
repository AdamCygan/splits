import { Link } from '@tanstack/react-router'
import {
  ChevronsUpDown,
  LayoutDashboard,
  LogOut,
  MessageSquarePlus,
  Search,
  UserRound,
} from 'lucide-react'
import { useId, useState } from 'react'
import type { ReactNode } from 'react'
import { Dialog, DialogContent, DialogSize } from '#/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import { shortcutLabel } from '#/features/commands/views/command-palette'
import { useConsent } from '#/features/legal/views/consent-context'
import { localeNames, locales } from '#/i18n/config'
import type { Locale } from '#/i18n/config'
import { useI18n, useMessages } from '#/i18n/context'
import { appMessages } from '#/i18n/messages/app'
import { commonMessages } from '#/i18n/messages/common'
import { clockPrefs, setClock, useClockPref } from '#/lib/clock'
import type { ClockPref } from '#/lib/clock'
import { setTheme, themes, useTheme } from '#/lib/theme'
import type { Theme } from '#/lib/theme'
import { cn } from '#/lib/utils'

const legalItem = 'px-1.5 py-1 text-xs font-normal text-ink-soft'

interface User {
  displayName: string
  email: string
}

interface InitialsProps {
  name: string
}

function initials(props: InitialsProps) {
  const { name } = props

  const parts = name.trim().split(/\s+/).filter(Boolean)
  const first = parts.at(0) ?? '?'
  const hasManyParts = parts.length > 1

  const last = hasManyParts ? (parts.at(-1) ?? '') : ''

  const initialLetters = last
    ? first.charAt(0) + last.charAt(0)
    : first.slice(0, 2)

  return initialLetters.toUpperCase()
}

interface AvatarProps {
  name: string
  className?: string
}

function Avatar(props: AvatarProps) {
  const { name, className } = props

  // Inicjały jako treść CSS: to dekoracja, nie tekst etykiety przycisku (WCAG 2.5.3).
  return (
    <span
      aria-hidden
      data-initials={initials({ name })}
      className={cn(
        'grid size-8 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold text-ink before:content-[attr(data-initials)]',
        className,
      )}
    />
  )
}

export interface AccountMenuProps {
  user: User
  onSignOut: () => void
  onOpenCommands?: () => void
  /** „Zgłoś problem albo pomysł” (okno zgłoszenia). */
  onFeedback?: () => void
  feedbackLabel?: string
  /**
   * Telefon i strona publiczna: sam awatar, a menu otwiera się jako okno (od dołu na telefonie),
   * bo długa lista rozwijana nie mieści się na niskim ekranie.
   */
  compact?: boolean
  /** Motyw i format godziny (tylko w panelu; na stronie publicznej nie mają znaczenia). */
  showPreferences?: boolean
  /** „Otwórz aplikację” na górze menu (strona publiczna po zalogowaniu). */
  showOpenApp?: boolean
}

/**
 * Menu konta: wszystko, co nie jest pracą (motyw, język, dokumenty, wylogowanie),
 * w jednym miejscu zamiast w stopce paska bocznego. `compact` to sam awatar (telefon).
 */
export function AccountMenu(props: AccountMenuProps) {
  const {
    user,
    onSignOut,
    onOpenCommands,
    onFeedback,
    feedbackLabel,
    compact,
    showPreferences,
    showOpenApp,
  } = props

  if (compact) {
    return (
      <AccountSheet
        user={user}
        onSignOut={onSignOut}
        onOpenCommands={onOpenCommands}
        onFeedback={onFeedback}
        feedbackLabel={feedbackLabel}
        compact={compact}
        showPreferences={showPreferences}
        showOpenApp={showOpenApp}
      />
    )
  }

  return (
    <AccountDropdown
      user={user}
      onSignOut={onSignOut}
      onOpenCommands={onOpenCommands}
      onFeedback={onFeedback}
      feedbackLabel={feedbackLabel}
      compact={compact}
      showPreferences={showPreferences}
      showOpenApp={showOpenApp}
    />
  )
}

function AccountDropdown(props: AccountMenuProps) {
  const { user, onSignOut, onOpenCommands, onFeedback, feedbackLabel } = props

  const messages = useMessages({ dictionary: appMessages })
  const common = useMessages({ dictionary: commonMessages })
  const { locale, setLocale } = useI18n()
  const theme = useTheme()
  const clock = useClockPref()
  const { openSettings } = useConsent()

  const trigger: ReactNode = (
    <button
      type="button"
      className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-muted data-[state=open]:bg-muted"
    >
      {/* Nazwa = widoczny tekst poprzedzony „Menu konta” (WCAG 2.5.3). */}
      <span className="sr-only">{messages.menu.open}: </span>
      <Avatar name={user.displayName} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">
          {user.displayName}
        </span>
        <span className="block truncate text-xs text-ink-soft">
          {user.email}
        </span>
      </span>
      <ChevronsUpDown aria-hidden className="size-4 shrink-0 text-ink-soft" />
    </button>
  )

  const hasOnFeedbackAndHasFeedbackLabel = onFeedback && feedbackLabel

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent align="start" side="top" className="w-64">
        <DropdownMenuItem asChild>
          <Link to="/app/settings/account">
            <UserRound aria-hidden />
            {messages.menu.settings}
          </Link>
        </DropdownMenuItem>
        {onOpenCommands && (
          <DropdownMenuItem onSelect={onOpenCommands}>
            <Search aria-hidden />
            <span className="flex-1">{messages.menu.commands}</span>
            <kbd className="rounded border border-line px-1.5 text-[0.6875rem] text-ink-soft">
              {shortcutLabel()}
            </kbd>
          </DropdownMenuItem>
        )}
        {hasOnFeedbackAndHasFeedbackLabel && (
          <DropdownMenuItem onSelect={onFeedback}>
            <MessageSquarePlus aria-hidden />
            {feedbackLabel}
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuLabel>{messages.menu.theme}</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={theme}
          onValueChange={(selectedValue) =>
            setTheme({ theme: selectedValue as Theme })
          }
        >
          {themes.map((tableHeader) => (
            <DropdownMenuRadioItem key={tableHeader} value={tableHeader}>
              {messages.menu.themes[tableHeader]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>{messages.menu.clock}</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={clock}
          onValueChange={(selectedValue) =>
            setClock(selectedValue as ClockPref)
          }
        >
          {clockPrefs.map((clockPref) => (
            <DropdownMenuRadioItem key={clockPref} value={clockPref}>
              {messages.menu.clocks[clockPref]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>{messages.menu.language}</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={locale}
          onValueChange={(selectedValue) =>
            void setLocale(selectedValue as Locale)
          }
        >
          {locales.map((availableLocale) => (
            <DropdownMenuRadioItem
              key={availableLocale}
              value={availableLocale}
              lang={availableLocale}
            >
              {localeNames[availableLocale]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <div className="flex flex-wrap px-1">
          <DropdownMenuItem asChild className={legalItem}>
            <Link to="/terms">{common.legal.terms}</Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild className={legalItem}>
            <Link to="/privacy">{common.legal.privacy}</Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild className={legalItem}>
            <Link to="/accessibility">{common.legal.accessibility}</Link>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={openSettings} className={legalItem}>
            {common.legal.cookieSettings}
          </DropdownMenuItem>
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onSignOut}>
          <LogOut aria-hidden />
          {messages.nav.logout}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

const sheetRow =
  'flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-[0.9375rem] hover:bg-muted'

interface ChoiceGroupProps<TValue extends string> {
  legend: string
  value: TValue
  options: ReadonlyArray<TValue>
  labelOf: (option: TValue) => string
  onChange: (option: TValue) => void
  langOf?: (option: TValue) => string
}

/** Wybór jednej opcji jako przyciski obok siebie (radio): duże cele dotyku zamiast długiej listy. */
function ChoiceGroup<TValue extends string>(props: ChoiceGroupProps<TValue>) {
  const { legend, value, options, labelOf, onChange, langOf } = props

  const name = useId()

  return (
    <fieldset>
      <legend className="mb-2 text-sm font-semibold">{legend}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map((option) => (
          <label
            key={option}
            lang={langOf?.(option)}
            className="relative flex min-h-11 cursor-pointer items-center rounded-full border border-line px-3.5 text-sm has-[:checked]:border-ink has-[:checked]:bg-ink has-[:checked]:text-surface has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ink has-[:focus-visible]:ring-offset-2"
          >
            <input
              type="radio"
              name={name}
              value={option}
              checked={option === value}
              onChange={() => onChange(option)}
              className="sr-only"
            />
            {labelOf(option)}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

interface RunProps {
  action: () => void
}

/**
 * Menu konta jako okno: na telefonie wysuwa się od dołu i przewija, więc nic nie ucieka
 * poza ekran (lista rozwijana z motywem, językiem i wylogowaniem była dłuższa niż ekran).
 */
function AccountSheet(props: AccountMenuProps) {
  const {
    user,
    onSignOut,
    onOpenCommands,
    onFeedback,
    feedbackLabel,
    showPreferences = true,
    showOpenApp = false,
  } = props

  const messages = useMessages({ dictionary: appMessages })
  const common = useMessages({ dictionary: commonMessages })
  const { locale, setLocale } = useI18n()
  const theme = useTheme()
  const clock = useClockPref()
  const { openSettings } = useConsent()
  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)

  const run = (props: RunProps) => {
    const { action } = props

    return () => {
      close()
      action()
    }
  }

  const hasOnFeedbackAndHasFeedbackLabel = onFeedback && feedbackLabel

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <button
        type="button"
        aria-label={messages.menu.open}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="grid size-11 place-items-center rounded-full"
      >
        <Avatar name={user.displayName} />
      </button>
      <DialogContent
        size={DialogSize.Sm}
        title={user.displayName}
        description={user.email}
        closeLabel={messages.actions.close}
        className="max-sm:top-auto max-sm:bottom-0 max-sm:left-0 max-sm:max-h-[88dvh] max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none"
      >
        <nav aria-label={messages.menu.open} className="-mx-3 space-y-0.5">
          {showOpenApp && (
            <Link to="/app" className={sheetRow} onClick={close}>
              <LayoutDashboard aria-hidden className="size-4" />
              {common.nav.openApp}
            </Link>
          )}
          <Link to="/app/settings/account" className={sheetRow} onClick={close}>
            <UserRound aria-hidden className="size-4" />
            {messages.menu.settings}
          </Link>
          {onOpenCommands && (
            <button
              type="button"
              className={sheetRow}
              onClick={run({ action: onOpenCommands })}
            >
              <Search aria-hidden className="size-4" />
              {messages.menu.commands}
            </button>
          )}
          {hasOnFeedbackAndHasFeedbackLabel && (
            <button
              type="button"
              className={sheetRow}
              onClick={run({ action: onFeedback })}
            >
              <MessageSquarePlus aria-hidden className="size-4" />
              {feedbackLabel}
            </button>
          )}
        </nav>
        <div className="mt-5 space-y-5 border-t border-line pt-5">
          {showPreferences && (
            <ChoiceGroup
              legend={messages.menu.theme}
              value={theme}
              options={themes}
              labelOf={(option) => messages.menu.themes[option]}
              onChange={(option) => setTheme({ theme: option })}
            />
          )}
          {showPreferences && (
            <ChoiceGroup
              legend={messages.menu.clock}
              value={clock}
              options={clockPrefs}
              labelOf={(option) => messages.menu.clocks[option]}
              onChange={(option) => setClock(option)}
            />
          )}
          <ChoiceGroup
            legend={messages.menu.language}
            value={locale}
            options={locales}
            labelOf={(option) => localeNames[option]}
            langOf={(option) => option}
            onChange={(option) => void setLocale(option)}
          />
        </div>
        <div className="mt-5 flex flex-wrap gap-x-4 gap-y-1 border-t border-line pt-4 text-sm text-ink-soft">
          <Link to="/terms" className="py-1.5 hover:text-ink" onClick={close}>
            {common.legal.terms}
          </Link>
          <Link to="/privacy" className="py-1.5 hover:text-ink" onClick={close}>
            {common.legal.privacy}
          </Link>
          <Link
            to="/accessibility"
            className="py-1.5 hover:text-ink"
            onClick={close}
          >
            {common.legal.accessibility}
          </Link>
          <button
            type="button"
            className="py-1.5 hover:text-ink"
            onClick={run({ action: openSettings })}
          >
            {common.legal.cookieSettings}
          </button>
        </div>
        <button
          type="button"
          className={cn(sheetRow, '-mx-3 mt-3 border-t border-line pt-1')}
          onClick={run({ action: onSignOut })}
        >
          <LogOut aria-hidden className="size-4" />
          {messages.nav.logout}
        </button>
      </DialogContent>
    </Dialog>
  )
}
