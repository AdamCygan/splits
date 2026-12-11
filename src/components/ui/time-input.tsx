import { useEffect, useRef, useState } from 'react'
import type { ComponentProps } from 'react'
import { Popover } from 'radix-ui'
import { Clock } from 'lucide-react'
import { useI18n, useMessages } from '#/i18n/context'
import { commonMessages } from '#/i18n/messages/common'
import { displayTime, parseTime, useClockPref, uses12h } from '#/lib/clock'
import { cn } from '#/lib/utils'
import { fromMinutes, toMinutes } from '#/shared/domain/minutes'
import { Input } from './input'

export interface TimeInputProps extends Omit<
  ComponentProps<'input'>,
  'value' | 'onChange' | 'type'
> {
  value: string
  onChange: (value: string) => void
}

const SLOTS = Array.from({ length: 96 }, (_unused, index) => {
  const hash = String(Math.floor(index / 4)).padStart(2, '0')
  const match = String((index % 4) * 15).padStart(2, '0')

  return `${hash}:${match}`
})

export interface CommitProps {
  text: string
}

/**
 * Pole godziny w formacie aplikacji (24h albo 12h wg preferencji), zamiast systemowego
 * <input type="time">, który wygląda różnie w każdej przeglądarce. Wartość zawsze "HH:MM".
 * Wpisuje się swobodnie (930, 9:30, 2:30pm), strzałki zmieniają o 5 min, a zegar otwiera
 * listę co 15 minut. Tekst, którego nie da się odczytać, idzie dalej bez zmian, żeby
 * walidacja formularza pokazała błąd.
 */
export function TimeInput(props: TimeInputProps) {
  const { value, onChange, className, ...rest } = props

  const { tag } = useI18n()
  const messages = useMessages({ dictionary: commonMessages }).time
  const twelve = uses12h({ tag, preference: useClockPref() })
  // Tekst w trakcie edycji; null = pokazujemy sformatowaną wartość.
  const [draft, setDraft] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)

  const shown = draft ?? displayTime({ value, twelve })
  const parsed = parseTime({ raw: value })

  const commit = (props: CommitProps) => {
    const { text } = props

    return onChange(parseTime({ raw: text }) ?? text)
  }

  useEffect(() => {
    if (!open) {
      return
    }

    // Lista przewija się do wybranej godziny (albo najbliższej).
    const id = requestAnimationFrame(() => {
      const target = parsed ?? fromMinutes({ minutes: 9 * 60 })
      const slot = SLOTS.reduce((best, slotOption) => {
        const isCloser =
          Math.abs(
            toMinutes({ time: slotOption }) - toMinutes({ time: target }),
          ) < Math.abs(toMinutes({ time: best }) - toMinutes({ time: target }))

        const closest = isCloser ? slotOption : best

        return closest
      })

      listRef.current
        ?.querySelector<HTMLElement>(`[data-slot-time="${slot}"]`)
        ?.scrollIntoView({ block: 'center' })
    })

    return () => cancelAnimationFrame(id)
  }, [open, parsed])

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <div className={cn('relative', className)}>
        <Input
          {...rest}
          type="text"
          inputMode="text"
          autoComplete="off"
          spellCheck={false}
          title={messages.hint}
          value={shown}
          onFocus={(event) => {
            setDraft(displayTime({ value, twelve }))
            rest.onFocus?.(event)
          }}
          onChange={(event) => {
            setDraft(event.target.value)
            commit({ text: event.target.value })
          }}
          onBlur={(event) => {
            const hasDraft = draft !== null
            if (hasDraft) {
              commit({ text: draft })
            }

            setDraft(null)
            rest.onBlur?.(event)
          }}
          onKeyDown={(event) => {
            const isStepKey =
              event.key === 'ArrowUp' || event.key === 'ArrowDown'
            if (isStepKey) {
              event.preventDefault()
              const shiftKeyStep = event.shiftKey ? 60 : 5
              const isArrowUp = event.key === 'ArrowUp'

              const order = isArrowUp ? 1 : -1

              const step = shiftKeyStep * order
              const base = parsed ? toMinutes({ time: parsed }) : 9 * 60 - step
              const next = fromMinutes({
                minutes: Math.round((base + step) / 5) * 5,
              })

              onChange(next)
              setDraft(displayTime({ value: next, twelve }))
            }

            rest.onKeyDown?.(event)
          }}
          className="w-full pr-10 tabular-nums"
        />
        <Popover.Trigger asChild>
          <button
            type="button"
            aria-label={messages.pick}
            className="absolute top-1/2 right-1.5 grid size-8 -translate-y-1/2 place-items-center rounded-md text-ink-soft hover:bg-muted hover:text-ink"
          >
            <Clock aria-hidden className="size-4" />
          </button>
        </Popover.Trigger>
      </div>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          className="z-50 w-40 rounded-xl border border-line bg-surface p-1 shadow-[0_16px_48px_-12px_rgba(20,22,43,0.35)] data-[state=open]:animate-[fade-in_120ms_ease-out]"
        >
          <div
            ref={listRef}
            role="group"
            aria-label={messages.list}
            className="max-h-64 overflow-y-auto"
          >
            {SLOTS.map((slot) => (
              <button
                key={slot}
                type="button"
                data-slot-time={slot}
                aria-pressed={slot === parsed}
                onClick={() => {
                  onChange(slot)
                  setDraft(null)
                  setOpen(false)
                }}
                className="block w-full rounded-lg px-3 py-1.5 text-left text-sm tabular-nums hover:bg-muted aria-pressed:bg-[var(--selected)] aria-pressed:text-[var(--on-selected)]"
              >
                {displayTime({ value: slot, twelve })}
              </button>
            ))}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
