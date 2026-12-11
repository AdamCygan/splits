import { cn } from '#/lib/utils'

/** Skrót w tekście albo pojedynczy klawisz. */
export enum KbdVariant {
  Inline = 'inline',
  Key = 'key',
}

export interface KbdProps {
  children: string
  variant?: KbdVariant.Inline | KbdVariant.Key
  className?: string
}

/**
 * Klawisz w podpisach skrótów. `key` = wyraźny klawisz (lista szablonów), `inline` =
 * mały znacznik w tekście (podpowiedzi pod paletą poleceń).
 */
export function Kbd(props: KbdProps) {
  const { children, variant = KbdVariant.Inline, className } = props

  const isKey = variant === KbdVariant.Key

  const keyClasses = isKey
    ? 'inline-grid min-w-14 place-items-center rounded-md border border-b-[3px] border-line bg-surface px-2 py-0.5 text-xs font-semibold'
    : 'rounded border border-line px-1 text-[0.6875rem]'

  return (
    <kbd className={cn('font-sans', keyClasses, className)}>{children}</kbd>
  )
}
