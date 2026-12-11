import { useEffect, useMemo, useState } from 'react'
import { Pause, Play, Plus, RotateCcw } from 'lucide-react'
import { TickingTime } from '#/components/brand/ticking-time'
import {
  workKindColors,
  workKindOrder,
  WorkKind,
} from '#/features/task-types/domain/work-types'
import { useFormat, useI18n, useMessages } from '#/i18n/context'
import { fmt } from '#/i18n/format'
import { commonMessages } from '#/i18n/messages/common'
import { marketingMessages } from '#/i18n/messages/marketing'
import type { MarketingMessages } from '#/i18n/messages/marketing'

interface DemoTemplate {
  kind: WorkKind
  title: TitleKey
  duration: number
  storyPoints: number
}

/**
 * Interaktywne demo w hero: jeden dzień pracy na osi 9:00–17:00.
 * Szybkie szablony dopisują wpisy, timer można zatrzymać — sumy liczą się na żywo.
 */

const DAY_START = 9 * 60
const DAY_LENGTH = 8 * 60
const DAY_TARGET = 8 * 60

type TitleKey = keyof MarketingMessages['demo']['titles']

interface DemoEntry {
  id: string
  kind: WorkKind
  title: TitleKey
  start: number // minuty od 9:00
  duration: number
  storyPoints: number
  taskKey?: string // ten sam klucz = to samo zadanie (SP liczone raz)
}

const initialEntries: Array<DemoEntry> = [
  {
    id: 'e1',
    kind: WorkKind.Meeting,
    title: 'standup',
    start: 0,
    duration: 15,
    storyPoints: 0.5,
  },
  {
    id: 'e2',
    kind: WorkKind.Task,
    title: 'payment',
    start: 15,
    duration: 130,
    storyPoints: 3,
    taskKey: 'PAY-142',
  },
  {
    id: 'e3',
    kind: WorkKind.CodeReview,
    title: 'cr481',
    start: 145,
    duration: 25,
    storyPoints: 0.5,
  },
  {
    id: 'e4',
    kind: WorkKind.PairProgramming,
    title: 'pair',
    start: 210,
    duration: 60,
    storyPoints: 1,
  },
  {
    id: 'e5',
    kind: WorkKind.AdditionalWork,
    title: 'hotfix',
    start: 270,
    duration: 40,
    storyPoints: 0.5,
  },
]

const templates: Array<DemoTemplate> = [
  { kind: WorkKind.CodeReview, title: 'cr486', duration: 25, storyPoints: 0.5 },
  {
    kind: WorkKind.Meeting,
    title: 'refinement',
    duration: 30,
    storyPoints: 0.5,
  },
  {
    kind: WorkKind.PairProgramming,
    title: 'e2e',
    duration: 60,
    storyPoints: 1,
  },
]

const TIMER_TASK = {
  title: 'payment' as TitleKey,
  taskKey: 'PAY-142',
  storyPoints: 3,
}

/** Stała data demo (wtorek), sformatowana w języku użytkownika. */
const DEMO_DATE = new Date(Date.UTC(2025, 10, 4, 12))
const TIMER_START_SECONDS = 42 * 60 + 13

let idCounter = 0
const newId = () => `demo-${++idCounter}`

interface ClockProps {
  minutesFromStart: number
}

const clock = (props: ClockProps) => {
  const { minutesFromStart } = props

  const total = DAY_START + minutesFromStart

  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

export interface AddTemplateProps {
  template: (typeof templates)[number]
}

export function DayStripDemo() {
  const messages = useMessages({ dictionary: marketingMessages }).demo
  const workTypes = useMessages({ dictionary: commonMessages }).workTypes
  const format = useFormat()
  const { tag } = useI18n()
  const dateLabel = DEMO_DATE.toLocaleDateString(tag, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  })
  const [entries, setEntries] = useState(initialEntries)
  const [timerRunning, setTimerRunning] = useState(true)
  const [timerSeconds, setTimerSeconds] = useState(TIMER_START_SECONDS)

  useEffect(() => {
    if (!timerRunning) {
      return
    }

    const id = window.setInterval(
      () => setTimerSeconds((currentTimerSeconds) => currentTimerSeconds + 1),
      1000,
    )

    return () => window.clearInterval(id)
  }, [timerRunning])

  const cursor = entries.reduce(
    (end, demoEntry) => Math.max(end, demoEntry.start + demoEntry.duration),
    0,
  )
  const runningMinutes = timerRunning ? Math.floor(timerSeconds / 60) : 0
  const freeMinutes = DAY_LENGTH - cursor - runningMinutes

  const summary = useMemo(() => {
    const byKind = new Map<WorkKind, number>()
    const counted = new Set<string>()
    let points = 0

    for (const demoEntry of entries) {
      byKind.set(
        demoEntry.kind,
        (byKind.get(demoEntry.kind) ?? 0) + demoEntry.duration,
      )
      const key = demoEntry.taskKey ?? demoEntry.id
      const isNotCounted = !counted.has(key)
      if (isNotCounted) {
        counted.add(key)
        points += demoEntry.storyPoints
      }
    }

    if (timerRunning) {
      byKind.set(
        WorkKind.Task,
        (byKind.get(WorkKind.Task) ?? 0) + runningMinutes,
      )
      const isTimerNotCounted = !counted.has(TIMER_TASK.taskKey)
      if (isTimerNotCounted) {
        points += TIMER_TASK.storyPoints
      }
    }

    const total = [...byKind.values()].reduce(
      (totalItem, minutes) => totalItem + minutes,
      0,
    )

    return { byKind, points, total }
  }, [entries, timerRunning, runningMinutes])

  const addTemplate = (props: AddTemplateProps) => {
    const { template } = props

    const isOutOfTime = freeMinutes < template.duration
    if (isOutOfTime) {
      return
    }

    setEntries((previous) => [
      ...previous,
      {
        id: newId(),
        kind: template.kind,
        title: template.title,
        start: cursor,
        duration: template.duration,
        storyPoints: template.storyPoints,
      },
    ])
  }

  const toggleTimer = () => {
    if (timerRunning) {
      const minutes = Math.max(1, Math.floor(timerSeconds / 60))

      setEntries((previous) => [
        ...previous,
        {
          id: newId(),
          kind: WorkKind.Task,
          title: TIMER_TASK.title,
          start: cursor,
          duration: Math.min(minutes, DAY_LENGTH - cursor),
          storyPoints: TIMER_TASK.storyPoints,
          taskKey: TIMER_TASK.taskKey,
        },
      ])
      setTimerRunning(false)
    } else {
      setTimerSeconds(0)
      setTimerRunning(true)
    }
  }

  const reset = () => {
    setEntries(initialEntries)
    setTimerSeconds(TIMER_START_SECONDS)
    setTimerRunning(true)
  }

  const progress = Math.min(1, summary.total / DAY_TARGET)

  const buttonAriaLabel = timerRunning
    ? messages.stopTimer
    : messages.startTimer
  const timerRunningView = timerRunning ? (
    <Pause className="size-4" />
  ) : (
    <Play className="size-4 translate-x-px" />
  )
  const timerStoppedLabel = timerRunning
    ? messages.timerRunning
    : messages.timerStopped

  const showsRunningMinutes = timerRunning && runningMinutes > 0
  const isNearlyFull = freeMinutes < 25

  return (
    <div className="rounded-2xl border border-line bg-surface shadow-[0_1px_0_var(--line),0_24px_60px_-28px_rgba(20,22,43,0.28)]">
      {/* Nagłówek dnia */}
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 border-b border-line px-5 pt-5 pb-4 sm:px-7">
        <div>
          <p className="text-sm text-ink-soft first-letter:uppercase">
            {dateLabel}
          </p>
          <p className="type-heading text-2xl">{messages.yourDay}</p>
        </div>
        <div className="min-w-56 flex-1 sm:max-w-72">
          <div className="flex justify-between text-sm">
            <span className="text-ink-soft">{messages.logged}</span>
            <span className="font-semibold">
              {fmt({
                template: messages.ofTarget,
                variables: {
                  logged: format.minutes(summary.total),
                  target: format.minutes(DAY_TARGET),
                },
              })}
            </span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-ink transition-[width] duration-500"
              style={{ width: `${progress * 100}%` }}
            />
          </div>
        </div>
      </div>

      {/* Oś dnia */}
      <div className="px-5 pt-6 sm:px-7">
        <div
          className="relative h-14 overflow-hidden rounded-lg bg-[repeating-linear-gradient(90deg,var(--muted)_0,var(--muted)_calc(12.5%-1px),var(--line)_calc(12.5%-1px),var(--line)_12.5%)]"
          role="img"
          aria-label={fmt({
            template: messages.timelineLabel,
            variables: {
              count: format.plural(messages.entries, entries.length),
              total: format.minutes(summary.total),
            },
          })}
        >
          {entries.map((demoEntry, index) => {
            const isInitialEntry = index < initialEntries.length

            const animationDelay = isInitialEntry
              ? `${150 + index * 110}ms`
              : '0ms'

            return (
              <div
                key={demoEntry.id}
                className="strip-block absolute inset-y-0 border-r-2 border-surface"
                style={{
                  left: `${(demoEntry.start / DAY_LENGTH) * 100}%`,
                  width: `${(demoEntry.duration / DAY_LENGTH) * 100}%`,
                  background: workKindColors[demoEntry.kind].color,
                  animationDelay,
                }}
                title={`${clock({ minutesFromStart: demoEntry.start })}–${clock({ minutesFromStart: demoEntry.start + demoEntry.duration })} ${messages.titles[demoEntry.title]}`}
              />
            )
          })}
          {showsRunningMinutes && (
            <div
              className="absolute inset-y-0 bg-[repeating-linear-gradient(135deg,var(--wt-task)_0,var(--wt-task)_6px,color-mix(in_oklab,var(--wt-task)_70%,white)_6px,color-mix(in_oklab,var(--wt-task)_70%,white)_12px)]"
              style={{
                left: `${(cursor / DAY_LENGTH) * 100}%`,
                width: `${(Math.min(runningMinutes, DAY_LENGTH - cursor) / DAY_LENGTH) * 100}%`,
              }}
            />
          )}
        </div>
        <div
          className="mt-1.5 flex justify-between text-xs text-ink-faint"
          aria-hidden
        >
          {Array.from({ length: 9 }, (_unused, index) => (
            <span
              key={index}
              className="w-0 text-center first:text-left last:text-right"
            >
              <span className="inline-block -translate-x-1/2 first:translate-x-0">
                {9 + index}
              </span>
            </span>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 px-5 pt-5 pb-6 sm:px-7 lg:grid-cols-[minmax(0,1fr)_17rem]">
        {/* Timer + szablony */}
        <div className="space-y-4">
          <div className="flex items-center gap-4 rounded-xl bg-ink px-4 py-3 text-white">
            <button
              type="button"
              onClick={toggleTimer}
              className="grid size-10 shrink-0 place-items-center rounded-full bg-white text-ink transition-transform active:scale-95"
              aria-label={buttonAriaLabel}
            >
              {timerRunningView}
            </button>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm text-white/70">
                {timerStoppedLabel}
              </p>
              <p className="truncate font-medium">
                {messages.titles[TIMER_TASK.title]}
              </p>
            </div>
            <TickingTime
              seconds={timerSeconds}
              className="text-2xl font-semibold"
            />
          </div>

          <div>
            <p className="mb-2 text-sm text-ink-soft">
              {messages.templatesHint}
            </p>
            <div className="flex flex-wrap gap-2">
              {templates.map((template) => (
                <button
                  key={template.title}
                  type="button"
                  onClick={() => addTemplate({ template })}
                  disabled={freeMinutes < template.duration}
                  className="inline-flex items-center gap-2 rounded-full border border-line bg-surface py-1.5 pr-3.5 pl-2 text-sm font-medium transition-colors hover:border-ink-faint disabled:opacity-40"
                >
                  <span
                    className="grid size-5 place-items-center rounded-full"
                    style={{
                      background: workKindColors[template.kind].color,
                      color: workKindColors[template.kind].ink,
                    }}
                  >
                    <Plus className="size-3" strokeWidth={3} />
                  </span>
                  {workTypes[template.kind]},{' '}
                  {format.minutes(template.duration)}
                </button>
              ))}
              <button
                type="button"
                onClick={reset}
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm text-ink-soft hover:text-ink"
              >
                <RotateCcw className="size-3.5" />
                {messages.clear}
              </button>
            </div>
            {isNearlyFull && (
              <p className="mt-2 text-sm text-ink-soft" role="status">
                {messages.dayFull}
              </p>
            )}
          </div>

          <ol className="max-h-56 divide-y divide-line overflow-y-auto pr-1 text-sm">
            {[...entries].reverse().map((demoEntry) => (
              <li key={demoEntry.id} className="flex items-center gap-3 py-2">
                <span
                  className="size-2.5 shrink-0 rounded-full"
                  style={{ background: workKindColors[demoEntry.kind].color }}
                />
                <span className="w-24 shrink-0 text-ink-faint tabular-nums">
                  {clock({ minutesFromStart: demoEntry.start })}–
                  {clock({
                    minutesFromStart: demoEntry.start + demoEntry.duration,
                  })}
                </span>
                <span className="min-w-0 flex-1 truncate">
                  {messages.titles[demoEntry.title]}
                </span>
                <span className="shrink-0 text-ink-soft">
                  {format.minutes(demoEntry.duration)}
                </span>
              </li>
            ))}
          </ol>
        </div>

        {/* Podsumowanie dnia */}
        <aside
          className="rounded-xl border border-line p-4"
          aria-label={messages.summary}
        >
          <p className="text-sm text-ink-soft">{messages.spToday}</p>
          <p className="type-heading text-4xl">{format.sp(summary.points)}</p>
          <ul className="mt-4 space-y-2 text-sm">
            {workKindOrder
              .filter((kind) => (summary.byKind.get(kind) ?? 0) > 0)
              .map((kind) => (
                <li key={kind} className="flex items-center gap-2">
                  <span
                    className="size-2.5 rounded-sm"
                    style={{ background: workKindColors[kind].color }}
                  />
                  <span className="flex-1">{workTypes[kind]}</span>
                  <span className="font-medium">
                    {format.minutes(summary.byKind.get(kind) ?? 0)}
                  </span>
                </li>
              ))}
          </ul>
        </aside>
      </div>
    </div>
  )
}
