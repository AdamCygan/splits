import type { TaskType } from '#/features/task-types/data/dto'
import type { TimeEntry } from '#/features/time-entries/data/dto'
import { hourOptions } from '#/lib/clock'
import {
  taskKeyOf,
  taskStats,
  SummaryPlaceholder,
} from '#/features/tasks/domain/summary'
import type { SummaryValues, TaskStats } from '#/features/tasks/domain/summary'
import type { Locale } from '#/i18n/config'
import { formatMinutes, formatNumber, plural } from '#/i18n/format'
import { localeTags } from '#/i18n/config'
import { commonMessages } from '#/i18n/messages/common'
import { entriesMessages } from '#/i18n/messages/entries'
import { settingsMessages } from '#/i18n/messages/settings'

interface DayLabelProps {
  locale: Locale
  date: string
}

const dayLabel = (props: DayLabelProps) => {
  const { locale, date } = props

  return new Intl.DateTimeFormat(localeTags[locale], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`))
}

interface ClockProps {
  locale: Locale
  time: string
}

const clock = (props: ClockProps) => {
  const { locale, time } = props

  return (
    new Intl.DateTimeFormat(localeTags[locale], {
      ...hourOptions({ tag: localeTags[locale] }),
      timeZone: 'UTC',
    })
      .format(new Date(`1970-01-01T${time}:00Z`))
      // Zwykła spacja zamiast wąskiej (ICU): tekst wklejany do Jiry czy Slacka wygląda tak samo wszędzie.
      .replace(/[\u202f\u00a0]/g, ' ')
  )
}

export interface SummaryValuesProps {
  locale: Locale
  stats: TaskStats
  entry: Pick<TimeEntry, 'title' | 'link'>
  type: Pick<TaskType, 'name'> | undefined
}

/** Wartości pól szablonu dla zadania, sformatowane w języku użytkownika. */
export function summaryValues(props: SummaryValuesProps): SummaryValues {
  const { locale, stats, entry, type } = props

  const messages = entriesMessages[locale].taskSummary

  const total = formatMinutes({ locale, total: stats.totalMinutes })
  const sessions = plural({
    locale,
    forms: messages.sessions,
    count: stats.sessions,
  })
  const days = plural({
    locale,
    forms: messages.days,
    count: stats.days.length,
  })
  const storyPoints = stats.storyPoints
  const noStoryPoints = storyPoints === null

  const storyPointsText = noStoryPoints
    ? messages.noSp
    : `${formatNumber({ locale, value: storyPoints })} SP`
  const typeValue = type?.name ?? ''
  const key = taskKeyOf({ entry }) ?? ''
  const link = entry.link ?? ''
  const first = stats.first ? dayLabel({ locale, date: stats.first }) : ''
  const last = stats.last ? dayLabel({ locale, date: stats.last }) : ''
  const notes = stats.notes.length
    ? stats.notes
        .map(({ date, start, end, minutes, note }) => {
          const hasStartAndHasEnd = start && end

          const timeText = hasStartAndHasEnd
            ? `${clock({ locale, time: start })}–${clock({ locale, time: end })}`
            : formatMinutes({ locale, total: minutes })

          return `- ${dayLabel({ locale, date })}, ${
            timeText
          }: ${note.replace(/\n+/g, ' ').trim()}`
        })
        .join('\n')
    : messages.noNotes
  const intervals = stats.days
    .map(({ date }) => {
      const ranges = stats.intervals
        .filter((interval) => interval.date === date)
        .map((interval) => {
          const intervalEnd = interval.end
          const intervalStart = interval.start
          const hasIntervalTimes = intervalStart && intervalEnd

          const intervalMinutes = interval.minutes
          const intervalText = hasIntervalTimes
            ? `${clock({ locale, time: intervalStart })}–${clock({ locale, time: intervalEnd })} (${formatMinutes({ locale, total: intervalMinutes })})`
            : formatMinutes({ locale, total: intervalMinutes })

          return intervalText
        })

      return `- ${dayLabel({ locale, date })}: ${ranges.join(', ')}`
    })
    .join('\n')
  const overtime = stats.overtimeMinutes
    ? [
        `${messages.overtime}: ${formatMinutes({ locale, total: stats.overtimeMinutes })}`,
        ...stats.overtimeNotes.map(
          ({ date, minutes, note }) =>
            `- ${dayLabel({ locale, date })}, ${formatMinutes({ locale, total: minutes })}: ${note.replace(/\n+/g, ' ')}`,
        ),
      ].join('\n')
    : messages.noOvertime
  const breakdown = stats.days
    .map(
      ({ date, minutes }) =>
        `- ${dayLabel({ locale, date })}: ${formatMinutes({ locale, total: minutes })}`,
    )
    .join('\n')

  return {
    [SummaryPlaceholder.Task]: entry.title,
    total,
    sessions,
    days,
    [SummaryPlaceholder.Sp]: storyPointsText,
    [SummaryPlaceholder.Type]: typeValue,
    key,
    link,
    first,
    last,
    // Każda notatka z dniem i godzinami sesji, w której powstała.
    notes,
    intervals,
    overtime,
    breakdown,
  }
}

export interface DefaultSummaryTemplateProps {
  locale: Locale
}

export const defaultSummaryTemplate = (props: DefaultSummaryTemplateProps) => {
  const { locale } = props

  return settingsMessages[locale].summaries.defaultTemplate
}

export interface SampleValuesProps {
  locale: Locale
}

/** Przykładowe zadanie do podglądu w edytorze szablonu. */
export function sampleValues(props: SampleValuesProps): SummaryValues {
  const { locale } = props

  const sample = settingsMessages[locale].summaries.sample
  const workDates = ['2026-11-02', '2026-11-03', '2026-11-04']
  const entries: Array<TimeEntry> = [130, 95, 40].map((minutes, index) => {
    const isThirdColumn = index === 2

    const overtimeMinutes = isThirdColumn ? 40 : null
    const overtimeNote = isThirdColumn ? sample.overtime : null

    const id = String(index)
    const note = sample.notes[index] ?? null

    return {
      id,
      taskTypeId: 'task',
      projectId: null,
      title: sample.task,
      link: 'https://acme.atlassian.net/browse/PAY-142',
      storyPoints: 3,
      workDate: workDates[index]!,
      startTime: ['09:15', '13:00', '06:40'][index]!,
      endTime: ['11:25', '14:35', '07:20'][index]!,
      durationMinutes: minutes,
      note,
      overtimeMinutes,
      overtimeNote,
      estimateMinutes: null,
      extensionMinutes: null,
      extensionNote: null,
      finishedAt: null,
      running: false,
      paused: false,
      startedAt: null,
      createdAt: '',
    }
  })

  return summaryValues({
    locale,
    stats: taskStats({ entries }),
    entry: entries[0]!,
    type: {
      name: commonMessages[locale].workTypes.task,
    },
  })
}
