import type { TimeEntry } from '#/features/time-entries/data/dto'
import { diffDays } from '#/shared/domain/dates'
import type { MinuteRange } from '#/features/day/domain/day-summary'
import { toMinutes } from '#/features/time-entries/domain/entries'

export interface TaskDay {
  date: string
  minutes: number
  sessions: number
}

/** Coś, co wcisnęło się między dwie sesje zadania tego samego dnia. */
export interface Interrupter {
  title: string
  taskTypeId: string
  minutes: number
  /** W ilu przerwach zadania się pojawiło. */
  times: number
}

export interface TaskGapEntry extends Pick<
  TimeEntry,
  'id' | 'title' | 'taskTypeId'
> {
  minutes: number
}

/** Przerwa w zadaniu: koniec jednej sesji, start kolejnej tego samego dnia, i co było pomiędzy. */
export interface TaskGap {
  date: string
  from: string
  to: string
  minutes: number
  between: Array<TaskGapEntry>
}

export interface TaskInsights {
  minutes: number
  sessions: number
  days: Array<TaskDay>
  firstDate: string
  lastDate: string
  /** Dni kalendarzowe od pierwszej do ostatniej sesji (włącznie). */
  spanDays: number
  averageSession: number
  longestSession: number
  shortestSession: number
  /** Ile razy wracałeś do zadania po czymś innym (przerwy między sesjami tego samego dnia). */
  gaps: Array<TaskGap>
  /** Średnio ile minut pracy przypada na jedno przerwanie (null = bez przerwań). */
  minutesPerInterruption: number | null
  interruptedBy: Array<Interrupter>
  overtimeMinutes: number
  extensionMinutes: number
}

interface IntervalProps {
  timeEntry: Pick<TimeEntry, 'startTime' | 'endTime'>
}

const interval = (props: IntervalProps) => {
  const { timeEntry } = props

  const endTime = timeEntry.endTime
  const startTime = timeEntry.startTime
  const hasStartTimeAndHasEndTime = startTime && endTime

  const span = hasStartTimeAndHasEndTime
    ? {
        start: toMinutes({ time: startTime }),
        end: toMinutes({ time: endTime }),
      }
    : null

  return span
}

export interface TaskInsightsProps {
  sessions: ReadonlyArray<TimeEntry>
  sameDays: ReadonlyArray<TimeEntry>
}

/**
 * Podsumowanie jednego zadania: czas, sesje, dni pracy i przerwania. `sessions` to wpisy
 * zadania, `sameDays` to wszystkie wpisy z dni, w których przy nim pracowałeś (także inne
 * zadania): z nich wiadomo, co wcisnęło się między sesje.
 */
export function taskInsights(props: TaskInsightsProps): TaskInsights | null {
  const { sessions, sameDays } = props

  const hasNoSessions = sessions.length === 0
  if (hasNoSessions) {
    return null
  }

  const ids = new Set(sessions.map((timeEntry) => timeEntry.id))
  const sorted = [...sessions].sort((left, right) =>
    (left.workDate + (left.startTime ?? '99:99')).localeCompare(
      right.workDate + (right.startTime ?? '99:99'),
    ),
  )
  const durations = sorted.map((timeEntry) => timeEntry.durationMinutes)
  const minutes = durations.reduce(
    (accumulator, duration) => accumulator + duration,
    0,
  )

  const byDate = new Map<string, Array<TimeEntry>>()

  for (const timeEntry of sorted) {
    byDate.set(timeEntry.workDate, [
      ...(byDate.get(timeEntry.workDate) ?? []),
      timeEntry,
    ])
  }

  const days = [...byDate.entries()].map(([date, list]) => ({
    date,
    minutes: list.reduce(
      (sum, timeEntry) => sum + timeEntry.durationMinutes,
      0,
    ),
    sessions: list.length,
  }))

  const gaps: Array<TaskGap> = []

  for (const [date, list] of byDate) {
    const timed = list
      .map((timeEntry) => ({ s: timeEntry, at: interval({ timeEntry }) }))
      .filter((point) => point.at !== null)
      .sort((left, right) => left.at!.start - right.at!.start)

    for (let index = 1; index < timed.length; index++) {
      const previous = timed[index - 1]!.at!
      const next = timed[index]!.at!
      const overlapsPrevious = next.start <= previous.end
      if (overlapsPrevious) {
        continue
      }

      const between = sameDays
        .filter((timeEntry) => {
          const isOtherSameDay =
            timeEntry.workDate === date && !ids.has(timeEntry.id)

          return isOtherSameDay
        })
        .flatMap((timeEntry) => {
          const at = interval({ timeEntry })
          if (!at) {
            return []
          }

          const overlap =
            Math.min(at.end, next.start) - Math.max(at.start, previous.end)

          const hasOverlap = overlap > 0

          const overlaps = hasOverlap
            ? [
                {
                  id: timeEntry.id,
                  title: timeEntry.title,
                  taskTypeId: timeEntry.taskTypeId,
                  minutes: overlap,
                },
              ]
            : []

          return overlaps
        })

      gaps.push({
        date,
        from: timed[index - 1]!.s.endTime!,
        to: timed[index]!.s.startTime!,
        minutes: next.start - previous.end,
        between,
      })
    }
  }

  const interrupters = new Map<string, Interrupter>()

  for (const gap of gaps) {
    for (const interruption of gap.between) {
      const key = `${interruption.taskTypeId}|${interruption.title}`
      const known = interrupters.get(key)
      if (known) {
        known.minutes += interruption.minutes
        known.times++
      } else {
        interrupters.set(key, {
          title: interruption.title,
          taskTypeId: interruption.taskTypeId,
          minutes: interruption.minutes,
          times: 1,
        })
      }
    }
  }

  const firstDate = sorted[0]!.workDate
  const lastDate = sorted.at(-1)!.workDate

  const spanDays = diffDays({ from: firstDate, to: lastDate }) + 1
  const averageSession = Math.round(minutes / sorted.length)
  const longestSession = Math.max(...durations)
  const shortestSession = Math.min(...durations)
  const hasGaps = gaps.length > 0

  const minutesPerInterruption = hasGaps
    ? Math.round(minutes / gaps.length)
    : null
  const interruptedBy = [...interrupters.values()].sort(
    (left, right) => right.minutes - left.minutes,
  )
  const overtimeMinutes = sorted.reduce(
    (accumulator, timeEntry) => accumulator + (timeEntry.overtimeMinutes ?? 0),
    0,
  )
  const extensionMinutes = sorted.reduce(
    (accumulator, timeEntry) => accumulator + (timeEntry.extensionMinutes ?? 0),
    0,
  )

  return {
    minutes,
    sessions: sorted.length,
    days,
    firstDate,
    lastDate,
    spanDays,
    averageSession,
    longestSession,
    shortestSession,
    gaps,
    minutesPerInterruption,
    interruptedBy,
    overtimeMinutes,
    extensionMinutes,
  }
}

/** Odcinek na osi dnia zadania: wpis z godzinami (`own` = sesja tego zadania). */
export interface TaskDaySegment<TEntry> {
  entry: TEntry
  start: number
  end: number
  own: boolean
}

export interface TaskDayTimelineProps<
  TEntry extends Pick<
    TimeEntry,
    'id' | 'workDate' | 'startTime' | 'endTime' | 'durationMinutes'
  >,
> {
  date: string
  sessions: ReadonlyArray<TEntry>
  sameDays: ReadonlyArray<TEntry>
}

/**
 * Oś jednego dnia zadania: wszystkie wpisy z godzinami tego dnia (sesje zadania i inna
 * praca), zakres osi od najwcześniejszego do najpóźniejszego (co najmniej godzina) i czas
 * sesji zadania bez godzin.
 */
export function taskDayTimeline<
  TEntry extends Pick<
    TimeEntry,
    'id' | 'workDate' | 'startTime' | 'endTime' | 'durationMinutes'
  >,
>(props: TaskDayTimelineProps<TEntry>) {
  const { date, sessions, sameDays } = props

  const own = new Set(sessions.map((session) => session.id))
  const segments: Array<TaskDaySegment<TEntry>> = sameDays.flatMap(
    (sameDay) => {
      const endTime = sameDay.endTime
      const startTime = sameDay.startTime
      const isTimedSameDay = sameDay.workDate === date && startTime && endTime

      const sameDaySpans = isTimedSameDay
        ? [
            {
              entry: sameDay,
              start: toMinutes({ time: startTime }),
              end: toMinutes({ time: endTime }),
              own: own.has(sameDay.id),
            },
          ]
        : []

      return sameDaySpans
    },
  )
  const from = Math.min(
    ...segments.map((taskDaySegment) => taskDaySegment.start),
    24 * 60,
  )
  const to = Math.max(
    ...segments.map((taskDaySegment) => taskDaySegment.end),
    0,
  )
  const span = Math.max(60, to - from)

  const untimedMinutes = sessions
    .filter((session) => {
      const isUntimedSameDay =
        session.workDate === date && !(session.startTime && session.endTime)

      return isUntimedSameDay
    })
    .reduce((sum, session) => sum + session.durationMinutes, 0)
  const place = (minuteRange: MinuteRange) => ({
    left: ((minuteRange.start - from) / span) * 100,
    width: (Math.max(1, minuteRange.end - minuteRange.start) / span) * 100,
  })

  return {
    segments,
    from,
    to,
    untimedMinutes,
    /** Pozycja i szerokość odcinka na osi (w procentach). */
    place,
  }
}

export enum TaskNoteKind {
  Note = 'note',
  Overtime = 'overtime',
  Extension = 'extension',
}

/** Jedna z trzech notatek sesji (pusta, gdy sesja jej nie ma). */
interface SessionNote {
  kind: TaskNoteKind
  text: string | null
}

export interface TaskNotesProps {
  sessions: ReadonlyArray<
    Pick<
      TimeEntry,
      | 'id'
      | 'workDate'
      | 'startTime'
      | 'endTime'
      | 'durationMinutes'
      | 'note'
      | 'overtimeNote'
      | 'extensionNote'
    >
  >
}

/** Notatki z sesji zadania (notatka, powód nadgodzin, powód przedłużenia), od najstarszej. */
export function taskNotes(props: TaskNotesProps) {
  const { sessions } = props

  return sessions.flatMap((session) => {
    const sessionNotes: ReadonlyArray<SessionNote> = [
      { kind: TaskNoteKind.Note, text: session.note },
      { kind: TaskNoteKind.Overtime, text: session.overtimeNote },
      { kind: TaskNoteKind.Extension, text: session.extensionNote },
    ]

    return sessionNotes
      .filter(({ text }) => Boolean(text))
      .map(({ kind, text }) => ({
        id: `${session.id}-${kind}`,
        kind,
        text: text!,
        entryId: session.id,
        date: session.workDate,
        start: session.startTime,
        end: session.endTime,
        minutes: session.durationMinutes,
      }))
  })
}
