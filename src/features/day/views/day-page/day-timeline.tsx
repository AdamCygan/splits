import { useId, useState } from 'react'
import type { MouseEvent } from 'react'
import { Panel } from '#/components/ui/panel'
import { stackOrder } from '#/features/reports/domain/analytics'
import {
  blockIndexAt,
  timelineAxis,
  DayBlockKind,
} from '#/features/day/domain/day-summary'
import type { DayBlock } from '#/features/day/domain/day-summary'
import { useFormat, useMessages } from '#/i18n/context'
import { fmt } from '#/i18n/format'
import { dayViewMessages } from '#/i18n/messages/day-view'
import { cn } from '#/lib/utils'
import type { DayViewModel } from '../../controllers/use-day'

const BREAK_FILL =
  'repeating-linear-gradient(135deg, var(--ink-faint) 0 2px, transparent 2px 6px)'

export interface DayTimelineProps {
  viewModel: DayViewModel
}

export interface LabelOfProps {
  dayBlock: DayBlock
}

export interface MinuteAtProps {
  mouseEvent: MouseEvent<HTMLElement>
}

/**
 * Oś dnia: sesje w kolorze rodzaju pracy, przerwy w paski. Mysz albo strzałki wybierają
 * odcinek (dymek ze szczegółami), kliknięcie albo Enter otwiera zadanie.
 */
export function DayTimeline(props: DayTimelineProps) {
  const { viewModel } = props

  const messages = useMessages({ dictionary: dayViewMessages }).timeline
  const format = useFormat()
  const [active, setActive] = useState<number | null>(null)
  const liveId = useId()
  const { blocks, span, untimed: untimedEntries } = viewModel.summary
  // Wpisy bez godzin (np. spotkanie dopisane samym czasem) pod osią, żeby nic z dnia nie znikało.
  const spanClasses = span ? 'mt-5' : 'mt-1'

  const untimed = untimedEntries.length > 0 && (
    <section aria-label={messages.untimedTitle} className={cn(spanClasses)}>
      <h3 className="text-sm font-semibold">{messages.untimedTitle}</h3>
      <ul className="mt-2 flex flex-wrap gap-2">
        {untimedEntries.map((untimedEntry) => {
          const name = `${viewModel.typeOf(untimedEntry.taskTypeId)?.name ?? ''}: ${untimedEntry.title}`

          return (
            <li key={untimedEntry.id} className="max-w-full min-w-0">
              <button
                type="button"
                onClick={() =>
                  viewModel.openBlock({
                    kind: DayBlockKind.Work,
                    taskKey: untimedEntry.taskKey,
                  })
                }
                className="flex max-w-full items-center gap-2 rounded-full border border-line px-3 py-1.5 text-sm hover:bg-muted"
              >
                <span
                  aria-hidden
                  className="size-2.5 shrink-0 rounded-full"
                  style={{
                    background: viewModel.colorOf(untimedEntry.taskTypeId),
                  }}
                />
                {/* Nazwa = widoczny tekst (WCAG 2.5.3) i dopisek dla czytników na końcu. */}
                <span className="truncate">{name}</span>
                <span className="font-semibold tabular-nums">
                  {format.minutes(untimedEntry.minutes)}
                </span>
                <span className="sr-only">, {messages.open}</span>
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )

  if (!span) {
    return (
      <Panel title={messages.title} lead={messages.lead}>
        <p className="text-sm text-ink-soft">{messages.noTimes}</p>
        {untimed}
      </Panel>
    )
  }

  const axis = timelineAxis({ span })
  const used = stackOrder({
    types: viewModel.types.filter((type) =>
      blocks.some((dayBlock) => dayBlock.taskTypeId === type.id),
    ),
  })

  const labelOf = (props: LabelOfProps) => {
    const { dayBlock } = props

    const isBreak = dayBlock.kind === DayBlockKind.Break

    const blockLabel = isBreak
      ? messages.break
      : `${viewModel.typeOf(dayBlock.taskTypeId)?.name ?? ''}: ${dayBlock.title}`

    return fmt({
      template: messages.block,
      variables: {
        name: blockLabel,
        from: format.time(dayBlock.start),
        to: format.time(dayBlock.end),
        time: format.minutes(dayBlock.minutes),
      },
    })
  }

  const minuteAt = (props: MinuteAtProps) => {
    const { mouseEvent } = props

    const box = mouseEvent.currentTarget.getBoundingClientRect()

    return axis.at((mouseEvent.clientX - box.left) / box.width)
  }

  const hasActive = active !== null

  const current = hasActive ? blocks[active] : undefined

  const currentText = current ? labelOf({ dayBlock: current }) : ''
  const kind = current?.kind
  const isCurrentBreak = kind === DayBlockKind.Break

  const currentTitle = isCurrentBreak ? messages.break : current?.title

  const hasAnyBlock = blocks.some(
    (dayBlock) => dayBlock.kind === DayBlockKind.Break,
  )
  const isWork = kind === DayBlockKind.Work

  return (
    <Panel title={messages.title} lead={messages.lead} className="mt-6">
      <ul className="mb-4 flex flex-wrap gap-x-4 gap-y-1.5 text-sm">
        {used.map((workType) => (
          <li key={workType.id} className="flex items-center gap-1.5">
            <span
              aria-hidden
              className="size-2.5 rounded-full"
              style={{ background: workType.color }}
            />
            {workType.name}
          </li>
        ))}
        {hasAnyBlock && (
          <li className="flex items-center gap-1.5">
            <span
              aria-hidden
              className="size-2.5 rounded-full border border-ink-faint"
              style={{ background: BREAK_FILL }}
            />
            {messages.break}
          </li>
        )}
      </ul>
      <div className="relative pt-1">
        <div
          role="group"
          tabIndex={0}
          aria-label={messages.keys}
          aria-describedby={liveId}
          className="relative h-14 cursor-pointer rounded-md bg-muted outline-offset-4"
          onPointerMove={(event) => {
            const blockIndexAtItem = blockIndexAt({
              blocks,
              minute: minuteAt({ mouseEvent: event }),
            })

            const isOutsideBlocks = blockIndexAtItem === -1

            const nextActive = isOutsideBlocks ? null : blockIndexAtItem

            setActive(nextActive)
          }}
          onPointerLeave={() => setActive(null)}
          // Odcinek pod kursorem (także przy dotyku, gdzie nie ma najechania).
          onClick={(event) =>
            viewModel.openBlock(
              blocks[
                blockIndexAt({
                  blocks,
                  minute: minuteAt({ mouseEvent: event }),
                })
              ],
            )
          }
          onFocus={() => setActive((previousIndex) => previousIndex ?? 0)}
          onBlur={() => setActive(null)}
          onKeyDown={(event) => {
            const isArrowRight = event.key === 'ArrowRight'
            const isArrowLeft = event.key === 'ArrowLeft'

            const move = isArrowRight ? 1 : isArrowLeft ? -1 : 0
            const isHomeKey = event.key === 'Home'
            const isEndKey = event.key === 'End'
            const isOpenKey = event.key === 'Enter' || event.key === ' '
            if (move) {
              setActive((previousIndex) =>
                Math.min(
                  blocks.length - 1,
                  Math.max(0, (previousIndex ?? -1) + move),
                ),
              )
            } else if (isHomeKey) {
              setActive(0)
            } else if (isEndKey) {
              setActive(blocks.length - 1)
            } else if (isOpenKey) {
              viewModel.openBlock(current)
            } else {
              return
            }

            event.preventDefault()
          }}
        >
          {blocks.map((dayBlock, index) => {
            const isBreakBlock = dayBlock.kind === DayBlockKind.Break

            const breakClasses = isBreakBlock
              ? 'inset-y-3 rounded-sm'
              : 'inset-y-0'
            const background = isBreakBlock
              ? BREAK_FILL
              : viewModel.colorOf(dayBlock.taskTypeId)

            return (
              <span
                key={dayBlock.id}
                aria-hidden
                className={cn(
                  'pointer-events-none absolute border-x border-surface',
                  breakClasses,
                  active === index && 'z-10 ring-2 ring-ink ring-offset-1',
                )}
                style={{
                  left: `${axis.x(dayBlock.start)}%`,
                  width: `max(3px, ${axis.x(dayBlock.end) - axis.x(dayBlock.start)}%)`,
                  background,
                }}
              />
            )
          })}
        </div>
        <p id={liveId} aria-live="polite" className="sr-only">
          {currentText}
        </p>
        {current && (
          <div
            role="presentation"
            className="pointer-events-none absolute bottom-full z-20 mb-2 w-max max-w-64 rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-lg"
            style={{
              left: `${Math.min(Math.max(axis.x((current.start + current.end) / 2), 12), 88)}%`,
              transform: 'translateX(-50%)',
            }}
          >
            <p className="font-semibold">{currentTitle}</p>
            <p className="mt-0.5 text-ink-soft tabular-nums">
              {format.timeRange(current.start, current.end)},{' '}
              {format.minutes(current.minutes)}
            </p>
            {isWork && <p className="mt-0.5 text-ink-soft">{messages.open}</p>}
          </div>
        )}
        <div
          aria-hidden
          className="relative mt-1.5 h-4 text-xs text-ink-soft tabular-nums"
        >
          {axis.ticks.map((tick, index) => {
            const last = axis.ticks.length - 1
            const edge = index === 0 || index === last
            // Na telefonie co druga godzina, inaczej etykiety (np. 10:00 AM) nachodzą na siebie.
            const isDense = axis.ticks.length > 5
            const isSkippedOnPhone =
              isDense && !edge && (index % 2 === 1 || last - index < 2)

            const noIndex = index === 0

            const indexClasses = noIndex
              ? 'left-0'
              : edge
                ? 'right-0'
                : '-translate-x-1/2'
            const labelStyle = edge ? undefined : { left: `${axis.x(tick)}%` }

            return (
              <span
                key={tick}
                className={cn(
                  'absolute',
                  indexClasses,
                  isSkippedOnPhone && 'max-sm:hidden',
                )}
                style={labelStyle}
              >
                {format.time(tick)}
              </span>
            )
          })}
        </div>
      </div>
      {untimed}
    </Panel>
  )
}
