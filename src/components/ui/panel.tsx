import { useId } from 'react'
import type { ReactNode } from 'react'
import { cn } from '#/lib/utils'

export interface PanelProps {
  title: string
  lead?: string
  level?: 2 | 3
  /** Treść pod opisem, przed zawartością (np. legenda wykresu). */
  headerExtra?: ReactNode
  className?: string
  children: ReactNode
}

/**
 * Karta sekcji strony: nagłówek (h2 domyślnie), krótki opis i treść. Sekcja jest
 * nazwanym regionem (aria-labelledby), więc czytniki ekranu mogą do niej przeskoczyć.
 */
export function Panel(props: PanelProps) {
  const { title, lead, level = 2, headerExtra, className, children } = props

  const id = useId()
  const isSectionHeading = level === 2

  const Heading = isSectionHeading ? 'h2' : 'h3'

  return (
    <section
      aria-labelledby={id}
      className={cn(
        'min-w-0 rounded-2xl border border-line bg-surface p-5 sm:p-6',
        className,
      )}
    >
      <Heading id={id} className="type-heading text-xl">
        {title}
      </Heading>
      {lead && <p className="mt-1 text-sm text-ink-soft">{lead}</p>}
      {headerExtra && <div className="mt-3">{headerExtra}</div>}
      <div className="mt-4">{children}</div>
    </section>
  )
}
