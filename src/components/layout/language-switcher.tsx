import { useId } from 'react'
import { Languages } from 'lucide-react'
import { locales, localeNames } from '#/i18n/config'
import { useI18n, useMessages } from '#/i18n/context'
import { commonMessages } from '#/i18n/messages/common'
import { cn } from '#/lib/utils'
import type { Locale } from '#/i18n/config'

export interface LanguageSwitcherProps {
  className?: string
}

/**
 * Wybór języka jako natywny <select>: najlepiej obsługiwany przez klawiaturę,
 * czytniki ekranu i telefony. Zmiana zapisuje się w ciasteczku i od razu przełącza UI.
 */
export function LanguageSwitcher(props: LanguageSwitcherProps) {
  const { className } = props

  const id = useId()
  const { locale, setLocale } = useI18n()
  const messages = useMessages({ dictionary: commonMessages }).language

  return (
    <div className={cn('inline-flex items-center gap-2 text-sm', className)}>
      <Languages aria-hidden className="size-4 text-ink-soft" />
      <label htmlFor={id} className="sr-only">
        {messages.label}
      </label>
      <select
        id={id}
        value={locale}
        onChange={(event) => void setLocale(event.target.value as Locale)}
        className="h-9 cursor-pointer rounded-md border border-line bg-surface pr-8 pl-2.5 text-ink"
      >
        {locales.map((availableLocale) => (
          <option
            key={availableLocale}
            value={availableLocale}
            lang={availableLocale}
          >
            {localeNames[availableLocale]}
          </option>
        ))}
      </select>
    </div>
  )
}
