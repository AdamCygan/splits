import { useId, useState } from 'react'
import { Clock, Coffee, Pencil, Play, Plus, Square } from 'lucide-react'
import { Button } from '#/components/ui/button'
import { useFormat, useMessages } from '#/i18n/context'
import { fmt } from '#/i18n/format'
import { workTimeMessages } from '#/i18n/messages/work-time'
import { cn } from '#/lib/utils'
import { fromMinutes } from '#/shared/domain/minutes'
import type { PrefillRange } from '#/features/time-entries/domain/entry-form'
import {
  useGapAsBreak,
  useOvertime,
  useWorkClock,
  useWorkTime,
} from '../controllers/use-work-time'
import { WorkSessionKind } from '../data/dto'
import type { WorkTimeViewModel } from '../controllers/use-work-time'
import { GAP_MINIMUM_MINUTES } from '../domain/work-day'
import type { MinuteSpan } from '../domain/work-day'
import { WorkHoursDialog } from './work-hours-dialog'
import type { WorkHoursPreset } from './work-hours-dialog'

/** Luka w paski, żeby różniła się od pracy nie tylko kolorem (WCAG 1.4.1). */
const GAP_FILL =
  'repeating-linear-gradient(135deg, var(--wt-review) 0 4px, transparent 4px 7px)'

export interface WorkTimeCardProps {
  date: string
  /** Luka → godziny od–do w formularzu wpisu. */
  onFillGap: (range: PrefillRange) => void
  className?: string
}

/**
 * Czas pracy na ekranie Dziś (gdy włączony w ustawieniach): „Zacznij pracę” i „Zakończ pracę”,
 * ile czasu trafiło do zadań i przerw, a gdzie i kiedy czas uciekł bez wpisu.
 */
export function WorkTimeCard(props: WorkTimeCardProps) {
  const { date, onFillGap, className } = props

  const viewModel = useWorkTime({ date })
  if (!viewModel.enabled) {
    return null
  }

  return (
    <WorkTimeSection
      viewModel={viewModel}
      onFillGap={onFillGap}
      date={date}
      className={className}
    />
  )
}

interface WorkTimeSectionProps {
  date: string
  className?: string
  viewModel: WorkTimeViewModel
  onFillGap: (range: PrefillRange) => void
}

function WorkTimeSection(props: WorkTimeSectionProps) {
  const { date, viewModel, onFillGap, className } = props

  const messages = useMessages({ dictionary: workTimeMessages })
  const format = useFormat()
  const headingId = useId()
  /** Otwarte okno godzin pracy i co wpisać w formularz; null = zamknięte. */
  const [dialog, setDialog] = useState<WorkHoursPreset | null>(null)
  const clock = useWorkClock()
  const { isToday, running, sessions, day, schedule, plan, dayOff } = viewModel
  const overtime = useOvertime({
    date,
    saved: sessions,
    from: plan.overtimeFrom,
  })

  const hasWork = day.workMinutes > 0
  const hasSchedule = schedule !== null
  const showsStart = isToday && !running && !hasSchedule
  const showsEnd = isToday && running !== null
  const isRunningToday = running?.workDate === date
  const runningLabel = running
    ? fmt({
        template: messages.runningSince,
        variables: { time: format.time(running.startTime) },
      })
    : null
  const regularSessions = sessions.filter(
    (session) => session.kind === WorkSessionKind.Regular,
  )
  const scheduleRange = schedule
    ? format.timeRange(schedule.start, schedule.end)
    : ''
  const scheduleLabel = plan.beforeSchedule
    ? fmt({
        template: messages.scheduleBefore,
        variables: {
          range: scheduleRange,
          time: format.time(schedule?.start ?? ''),
        },
      })
    : fmt({
        template: messages.scheduleLabel,
        variables: { range: scheduleRange },
      })
  const firstRegular = regularSessions[0]
  const lastRegular = regularSessions.at(-1)
  const lastRegularEnd = lastRegular?.endTime ?? null
  const hasChangedRange = firstRegular !== undefined && lastRegularEnd !== null
  const changedRange = hasChangedRange
    ? format.timeRange(firstRegular.startTime, lastRegularEnd)
    : null
  const changedLabel = changedRange
    ? fmt({
        template: messages.changedLabel,
        variables: { range: changedRange },
      })
    : null
  const isChangedDay = hasSchedule && changedLabel !== null
  const offLabel = dayOff ? messages.dayOff : messages.nonWorkingDay
  const showsOffLabel = hasSchedule && !viewModel.isWorkingDay && !hasWork
  const emptyLabel = isToday ? messages.notStarted : messages.pastEmpty
  const idleLabel = hasWork ? messages.lead : emptyLabel
  const scheduleStatus = plan.usesSchedule ? scheduleLabel : null
  const changedStatus = isChangedDay ? changedLabel : null
  const offStatus = showsOffLabel ? offLabel : null
  const baseLabel =
    runningLabel ?? scheduleStatus ?? changedStatus ?? offStatus ?? idleLabel
  const hasOvertime = day.overtimeMinutes > 0
  const statusLabel = hasOvertime
    ? fmt({
        template: messages.overtimeSuffix,
        variables: {
          label: baseLabel,
          time: format.minutes(day.overtimeMinutes),
        },
      })
    : baseLabel
  const canAddOvertime = !viewModel.isFuture
  const statsColumns = hasOvertime ? 'sm:grid-cols-4' : 'sm:grid-cols-3'
  const showsQuickOvertime = canAddOvertime && plan.overtimeFrom !== null
  const showsAddOvertime = canAddOvertime && !showsQuickOvertime
  const now = viewModel.now
  const canFillUntilNow =
    now !== null && plan.overtimeFrom !== null && now > plan.overtimeFrom
  const overtimeStart = fromMinutes({ minutes: plan.overtimeFrom ?? 17 * 60 })
  const differentDayLabel = isToday
    ? messages.differentToday
    : messages.differentDay
  const differentLabel = viewModel.isWorkingDay
    ? differentDayLabel
    : messages.sessions
  const openDifferent = () =>
    setDialog({
      kind: WorkSessionKind.Regular,
      from: firstRegular?.startTime ?? schedule?.start ?? '',
      to: lastRegular?.endTime ?? schedule?.end ?? '',
    })
  const openOvertime = () =>
    setDialog({ kind: WorkSessionKind.Overtime, from: overtimeStart, to: '' })
  const hasUnlogged = day.unloggedMinutes > 0
  const unloggedClasses = hasUnlogged ? 'text-warn' : undefined
  const hasOutside = day.outsideMinutes > 0
  const hasUntimed = day.untimedMinutes > 0
  const hasGaps = day.gaps.length > 0

  return (
    <section
      aria-labelledby={headingId}
      className={cn(
        'rounded-2xl border border-line bg-surface p-5 sm:p-6',
        className,
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 id={headingId} className="type-heading text-2xl">
            {messages.title}
          </h2>
          <p
            className={cn(
              'mt-1 text-sm text-ink-soft',
              isRunningToday && 'font-medium text-ink',
            )}
          >
            {statusLabel}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {showsStart && (
            <Button
              onClick={() => clock.start.mutate()}
              disabled={clock.start.isPending}
              aria-busy={clock.start.isPending}
            >
              <Play aria-hidden className="size-4" />
              {messages.start}
            </Button>
          )}
          {showsEnd && (
            <Button
              onClick={() => clock.end.mutate(running.id)}
              disabled={clock.end.isPending}
              aria-busy={clock.end.isPending}
            >
              <Square aria-hidden className="size-4" />
              {messages.end}
            </Button>
          )}
          {hasSchedule && (
            <Button variant="outline" onClick={openDifferent}>
              <Pencil aria-hidden className="size-4" />
              {differentLabel}
            </Button>
          )}
          {!hasSchedule && (
            <Button
              variant="outline"
              onClick={() =>
                setDialog({ kind: WorkSessionKind.Regular, from: '', to: '' })
              }
            >
              <Clock aria-hidden className="size-4" />
              {messages.sessions}
            </Button>
          )}
        </div>
      </div>

      {showsQuickOvertime && (
        <div
          role="group"
          aria-label={messages.overtime}
          className="mt-4 flex flex-wrap items-center gap-2"
        >
          <span aria-hidden className="mr-1 text-sm font-medium">
            {messages.overtime}
          </span>
          <Button
            size="sm"
            variant="outline"
            disabled={overtime.isPending}
            onClick={() => overtime.addMinutes(30)}
          >
            {messages.addHalfHour}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={overtime.isPending}
            onClick={() => overtime.addMinutes(60)}
          >
            {messages.addHour}
          </Button>
          {canFillUntilNow && (
            <Button
              size="sm"
              variant="outline"
              disabled={overtime.isPending}
              onClick={() => overtime.untilNow(now)}
            >
              {messages.untilNow}
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={openOvertime}>
            {messages.customOvertime}
          </Button>
        </div>
      )}
      {showsAddOvertime && (
        <div className="mt-4">
          <Button size="sm" variant="outline" onClick={openOvertime}>
            <Plus aria-hidden className="size-4" />
            {messages.addOvertime}
          </Button>
        </div>
      )}

      {hasWork && (
        <>
          <dl className={cn('mt-5 grid grid-cols-2 gap-4', statsColumns)}>
            <div>
              <dt className="text-sm text-ink-soft">{messages.stats.work}</dt>
              <dd className="text-xl font-semibold tabular-nums">
                {format.minutes(day.workMinutes)}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-ink-soft">
                {messages.stats.covered}
              </dt>
              <dd className="text-xl font-semibold tabular-nums">
                {format.minutes(day.workMinutes - day.unloggedMinutes)}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-ink-soft">
                {messages.stats.unlogged}
              </dt>
              <dd
                className={cn(
                  'text-xl font-semibold tabular-nums',
                  unloggedClasses,
                )}
              >
                {format.minutes(day.unloggedMinutes)}
              </dd>
            </div>
            {hasOvertime && (
              <div>
                <dt className="text-sm text-ink-soft">
                  {messages.overtimeStat}
                </dt>
                <dd className="text-xl font-semibold tabular-nums">
                  {format.minutes(day.overtimeMinutes)}
                </dd>
              </div>
            )}
          </dl>

          <WorkBar viewModel={viewModel} />

          <div className="mt-5">
            <h3 className="font-semibold">{messages.gapsTitle}</h3>
            <p className="text-sm text-ink-soft">
              {fmt({
                template: messages.gapsHint,
                variables: { min: GAP_MINIMUM_MINUTES },
              })}
            </p>
            {hasGaps && (
              <ul className="mt-3 flex flex-wrap gap-2">
                {day.gaps.map((gap) => (
                  <GapItem
                    key={gap.start}
                    date={date}
                    gap={gap}
                    onFill={onFillGap}
                  />
                ))}
              </ul>
            )}
            {!hasGaps && <p className="mt-2 text-sm">{messages.noGaps}</p>}
            {hasUntimed && (
              <p className="mt-3 text-sm text-ink-soft">
                {fmt({
                  template: messages.untimed,
                  variables: { time: format.minutes(day.untimedMinutes) },
                })}
              </p>
            )}
            {hasOutside && (
              <p className="mt-1 text-sm text-ink-soft">
                {messages.stats.outside}: {format.minutes(day.outsideMinutes)}
              </p>
            )}
          </div>
        </>
      )}

      {dialog && (
        <WorkHoursDialog
          date={date}
          sessions={sessions}
          preset={dialog}
          onClose={() => setDialog(null)}
        />
      )}
    </section>
  )
}

interface GapItemProps {
  date: string
  gap: MinuteSpan
  onFill: (range: PrefillRange) => void
}

function GapItem(props: GapItemProps) {
  const { date, gap, onFill } = props

  const messages = useMessages({ dictionary: workTimeMessages })
  const format = useFormat()
  const asBreak = useGapAsBreak({ date })
  const gapRange = format.timeRange(gap.start, gap.end)
  const range: PrefillRange = {
    start: fromMinutes({ minutes: gap.start }),
    end: fromMinutes({ minutes: gap.end }),
  }

  return (
    <li className="flex w-full flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-3xl border border-line py-1 pr-1 pl-3 text-sm sm:w-auto">
      <span className="flex items-center gap-2">
        <span className="tabular-nums">
          {format.timeRange(gap.start, gap.end)}
        </span>
        <span className="font-semibold tabular-nums">
          {format.minutes(gap.end - gap.start)}
        </span>
      </span>
      <span className="flex gap-1">
        <Button
          size="sm"
          variant="outline"
          className="rounded-full"
          onClick={() => onFill(range)}
        >
          {messages.fillGap}
          {/* Widoczna nazwa na początku (WCAG 2.5.3), godziny luki dla czytników ekranu. */}
          <span className="sr-only"> {gapRange}</span>
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="rounded-full"
          disabled={asBreak.isPending}
          aria-busy={asBreak.isPending}
          onClick={() => asBreak.mutate(gap)}
        >
          <Coffee aria-hidden className="size-4" />
          {messages.gapBreak}
          <span className="sr-only"> {gapRange}</span>
        </Button>
      </span>
    </li>
  )
}

interface WorkBarProps {
  viewModel: WorkTimeViewModel
}

/** Pasek dnia pracy: odcinki pracy, a na nich luki bez wpisu (w paski). */
function WorkBar(props: WorkBarProps) {
  const { viewModel } = props

  const messages = useMessages({ dictionary: workTimeMessages })
  const format = useFormat()
  const { work, gaps, overtime, unloggedMinutes } = viewModel.day
  const hasOvertime = overtime.length > 0
  const from = work[0]!.start
  const to = work.at(-1)!.end
  const width = Math.max(1, to - from)
  const offset = (minute: number) => ((minute - from) / width) * 100
  const barLabel = fmt({
    template: messages.bar,
    variables: {
      from: format.time(from),
      to: format.time(to),
      unlogged: format.minutes(unloggedMinutes),
    },
  })

  return (
    <div className="mt-5">
      <div
        role="img"
        aria-label={barLabel}
        className="relative h-6 overflow-hidden rounded-md bg-muted"
      >
        {work.map((span) => (
          <span
            key={`work-${span.start}`}
            className="absolute inset-y-0 bg-ink/80"
            style={{
              left: `${offset(span.start)}%`,
              width: `${offset(span.end) - offset(span.start)}%`,
            }}
          />
        ))}
        {gaps.map((gap) => (
          <span
            key={`gap-${gap.start}`}
            className="absolute inset-y-0 border-x border-surface bg-surface"
            style={{
              left: `${offset(gap.start)}%`,
              width: `max(3px, ${offset(gap.end) - offset(gap.start)}%)`,
              backgroundImage: GAP_FILL,
            }}
          />
        ))}
      </div>
      {hasOvertime && (
        <div aria-hidden className="relative mt-1 h-1.5">
          {/* Nadgodziny jako pasek pod osią: widać je także tam, gdzie są luką bez wpisu. */}
          {overtime.map((span) => (
            <span
              key={`overtime-${span.start}`}
              className="absolute inset-y-0 rounded-full bg-wt-extra"
              style={{
                left: `${offset(span.start)}%`,
                width: `${offset(span.end) - offset(span.start)}%`,
              }}
            />
          ))}
        </div>
      )}
      <div
        aria-hidden
        className="mt-1.5 flex justify-between text-xs text-ink-soft tabular-nums"
      >
        <span>{format.time(from)}</span>
        <span>{format.time(to)}</span>
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <li className="flex items-center gap-1.5">
          <span aria-hidden className="size-2.5 rounded-full bg-ink/80" />
          {messages.legendLogged}
        </li>
        <li className="flex items-center gap-1.5">
          <span
            aria-hidden
            className="size-2.5 rounded-full border border-wt-review"
            style={{ backgroundImage: GAP_FILL }}
          />
          {messages.legendGap}
        </li>
        {hasOvertime && (
          <li className="flex items-center gap-1.5">
            <span aria-hidden className="h-1.5 w-3 rounded-full bg-wt-extra" />
            {messages.legendOvertime}
          </li>
        )}
      </ul>
    </div>
  )
}
