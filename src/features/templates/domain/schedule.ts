import type {
  QuickTemplate,
  TemplateSchedule,
} from '#/features/templates/data/dto'
import type { TimeEntry } from '#/features/time-entries/data/dto'
import { weekday } from '#/shared/domain/dates'
import { fromMinutes, toMinutes } from '#/features/time-entries/domain/entries'

interface ScheduleRun {
  from: number
  to: number
  time: string
}

export interface ScheduledMeeting {
  template: QuickTemplate
  start: string
  end: string
}

export interface ScheduledOnProps {
  templates: ReadonlyArray<QuickTemplate>
  date: string
}

/**
 * Powtarzane szablony (np. daily) zaplanowane na `date`, od najwcześniejszego.
 * Koniec = start + czas trwania szablonu (najpóźniej 23:59).
 */
export function scheduledOn(props: ScheduledOnProps): Array<ScheduledMeeting> {
  const { templates, date } = props

  const day = weekday({ value: date })

  return templates
    .flatMap((template) => {
      const slot = template.schedule.find(
        (scheduleSlot) => scheduleSlot.day === day,
      )
      const duration = template.defaultDurationMinutes
      const cannotSchedule = !slot || duration === null
      if (cannotSchedule) {
        return []
      }

      const end = Math.min(
        toMinutes({ time: slot.time }) + duration,
        23 * 60 + 59,
      )

      return [
        { template, start: slot.time, end: fromMinutes({ minutes: end }) },
      ]
    })
    .sort((left, right) => left.start.localeCompare(right.start))
}

export interface IsLoggedProps {
  entries: ReadonlyArray<Pick<TimeEntry, 'taskTypeId' | 'title'>>
  template: Pick<QuickTemplate, 'taskTypeId' | 'title'>
}

/** Czy spotkanie z szablonu jest już wpisane tego dnia (ten sam typ i tytuł). */
export function isLogged(props: IsLoggedProps) {
  const { entries, template } = props

  const title = template.title.trim().toLocaleLowerCase()

  return entries.some((part) => {
    const isSameTask =
      part.taskTypeId === template.taskTypeId &&
      part.title.trim().toLocaleLowerCase() === title

    return isSameTask
  })
}

export interface SameTimeProps {
  schedule: TemplateSchedule
}

/** Godzina wspólna dla wszystkich dni harmonogramu; null = dni mają różne godziny. */
export function sameTime(props: SameTimeProps): string | null {
  const { schedule } = props

  const times = new Set(schedule.map((slot) => slot.time))

  const hasOneTime = times.size === 1

  const sharedTime = hasOneTime ? schedule[0]!.time : null

  return sharedTime
}

export interface ScheduleRunsProps {
  schedule: TemplateSchedule
  weekStartsOn: number
}

/**
 * Harmonogram do krótkiego opisu: kolejne dni tygodnia (od `weekStartsOn`) z tą samą
 * godziną łączą się w jeden przedział, np. pn 10:00, wt–pt 9:30.
 */
export function scheduleRuns(props: ScheduleRunsProps): Array<ScheduleRun> {
  const { schedule, weekStartsOn } = props

  const order = Array.from(
    { length: 7 },
    (_unused, index) => (weekStartsOn + index) % 7,
  )
  const byDay = new Map(schedule.map((slot) => [slot.day, slot.time]))
  const runs: Array<ScheduleRun> = []
  let previous: number | null = null

  for (const day of order) {
    const time = byDay.get(day)
    const last = runs.at(-1)
    const hasNoTime = time === undefined
    if (hasNoTime) {
      previous = null
      continue
    }

    const extendsLastRun = last && previous === last.to && last.time === time
    if (extendsLastRun) {
      last.to = day
    } else {
      runs.push({ from: day, to: day, time })
    }

    previous = day
  }

  return runs
}
