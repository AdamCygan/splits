import { maxOf } from '#/shared/domain/numbers'
import type { TimeEntry } from '#/features/time-entries/data/dto'
import { extractTaskKey } from '#/features/task-types/domain/rules'

/** Pola dostępne w szablonie podsumowania zadania. Kolejność = kolejność przycisków w edytorze. */
export enum SummaryPlaceholder {
  Task = 'task',
  Total = 'total',
  Sessions = 'sessions',
  Days = 'days',
  Sp = 'sp',
  Type = 'type',
  Key = 'key',
  Link = 'link',
  First = 'first',
  Last = 'last',
  Notes = 'notes',
  Breakdown = 'breakdown',
  Intervals = 'intervals',
  Overtime = 'overtime',
}

export const SUMMARY_PLACEHOLDERS = Object.values(SummaryPlaceholder)
export type SummaryValues = Record<SummaryPlaceholder, string>

export const SUMMARY_TEMPLATE_MAX = 2000

export interface SameTaskProps {
  entry: Pick<TimeEntry, 'link' | 'title' | 'taskTypeId'>
  otherEntry: Pick<TimeEntry, 'link' | 'title' | 'taskTypeId'>
}

/** Wpisy należące do tego samego zadania: ten sam link, a bez linku ten sam tytuł i typ. */
export function sameTask(props: SameTaskProps) {
  const { entry, otherEntry } = props

  const { link } = entry
  const otherLink = otherEntry.link
  const bothHaveLinks = link && otherLink
  if (bothHaveLinks) {
    return link.trim() === otherLink.trim()
  }

  const onlyOneHasLink = link || otherLink
  if (onlyOneHasLink) {
    return false
  }

  return (
    entry.taskTypeId === otherEntry.taskTypeId &&
    entry.title.trim().toLocaleLowerCase() ===
      otherEntry.title.trim().toLocaleLowerCase()
  )
}

export interface TaskDayMinutes {
  date: string
  minutes: number
}

export interface TaskInterval {
  date: string
  start: string | null
  end: string | null
  minutes: number
}

export interface TaskNote {
  date: string
  start: string | null
  end: string | null
  minutes: number
  note: string
}

export interface TaskOvertimeNote {
  date: string
  minutes: number
  note: string
}

export interface TaskStats {
  totalMinutes: number
  sessions: number
  days: Array<TaskDayMinutes>
  /** Odcinki czasu w kolejności: start i koniec ('HH:MM') albo null dla wpisów „sam czas”. */
  intervals: Array<TaskInterval>
  /** Największa wartość SP z wpisów (SP opisuje zadanie, nie sesję); null = zadanie bez SP. */
  storyPoints: number | null
  /** Notatki z sesji, od najstarszej, z godzinami sesji (null dla wpisów „sam czas”). */
  notes: Array<TaskNote>
  /** Nadgodziny zadania: łączny czas i opisy z wpisów, od najstarszego. */
  overtimeMinutes: number
  overtimeNotes: Array<TaskOvertimeNote>
  first: string
  last: string
}

export interface MaxPointsProps {
  entries: ReadonlyArray<Pick<TimeEntry, 'storyPoints'>>
}

/** SP zadania: największa wartość z jego wpisów, null gdy żaden wpis nie ma SP. */
export function maxPoints(props: MaxPointsProps): number | null {
  const { entries } = props

  return maxOf({ values: entries.map((part) => part.storyPoints) })
}

export interface MaxEstimateProps {
  entries: ReadonlyArray<Pick<TimeEntry, 'estimateMinutes'>>
}

/** Estymata zadania: największa podana w jego sesjach (null = żadna). */
export function maxEstimate(props: MaxEstimateProps): number | null {
  const { entries } = props

  return maxOf({ values: entries.map((part) => part.estimateMinutes) })
}

export interface TaskStatsProps {
  entries: ReadonlyArray<TimeEntry>
}

export function taskStats(props: TaskStatsProps): TaskStats {
  const { entries } = props

  const sorted = [...entries].sort((left, right) =>
    (left.workDate + (left.startTime ?? '')).localeCompare(
      right.workDate + (right.startTime ?? ''),
    ),
  )
  const byDay = new Map<string, number>()

  for (const timeEntry of sorted) {
    byDay.set(
      timeEntry.workDate,
      (byDay.get(timeEntry.workDate) ?? 0) + timeEntry.durationMinutes,
    )
  }

  const totalMinutes = sorted.reduce(
    (sum, timeEntry) => sum + timeEntry.durationMinutes,
    0,
  )
  const days = [...byDay].map(([date, minutes]) => ({ date, minutes }))
  const intervals = sorted.map((timeEntry) => ({
    date: timeEntry.workDate,
    start: timeEntry.startTime,
    end: timeEntry.endTime,
    minutes: timeEntry.durationMinutes,
  }))
  const storyPoints = maxPoints({ entries: sorted })
  const notes = sorted
    .filter((timeEntry) => timeEntry.note?.trim())
    .map((timeEntry) => ({
      date: timeEntry.workDate,
      start: timeEntry.startTime,
      end: timeEntry.endTime,
      minutes: timeEntry.durationMinutes,
      note: timeEntry.note!.trim(),
    }))
  const overtimeMinutes = sorted.reduce(
    (sum, timeEntry) => sum + (timeEntry.overtimeMinutes ?? 0),
    0,
  )
  const overtimeNotes = sorted
    .filter((timeEntry) => timeEntry.overtimeMinutes !== null)
    .map((timeEntry) => ({
      date: timeEntry.workDate,
      minutes: timeEntry.overtimeMinutes!,
      note: timeEntry.overtimeNote?.trim() ?? '',
    }))
  const first = sorted[0]?.workDate ?? ''
  const last = sorted.at(-1)?.workDate ?? ''

  return {
    totalMinutes,
    sessions: sorted.length,
    days,
    intervals,
    storyPoints,
    notes,
    overtimeMinutes,
    overtimeNotes,
    first,
    last,
  }
}

export interface RenderSummaryProps {
  template: string
  values: SummaryValues
}

/** Wypełnia {pola}; nieznane pola zostają bez zmian, żeby literówka była widoczna w podglądzie. */
export function renderSummary(props: RenderSummaryProps): string {
  const { template, values } = props

  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const isNameInSUMMARYPLACEHOLDERS = (
      SUMMARY_PLACEHOLDERS as ReadonlyArray<string>
    ).includes(name)

    const replacement = isNameInSUMMARYPLACEHOLDERS
      ? values[name as SummaryPlaceholder]
      : match

    return replacement
  })
}

export interface UnknownPlaceholdersProps {
  template: string
}

/** Pola z szablonu, których nie znamy (do ostrzeżenia w edytorze). */
export function unknownPlaceholders(
  props: UnknownPlaceholdersProps,
): Array<string> {
  const { template } = props

  const names = [...template.matchAll(/\{(\w+)\}/g)].map(
    (regExpExecArray) => regExpExecArray[1]!,
  )

  return [
    ...new Set(
      names.filter(
        (line) =>
          !(SUMMARY_PLACEHOLDERS as ReadonlyArray<string>).includes(line),
      ),
    ),
  ]
}

export interface TaskKeyOfProps {
  entry: Pick<TimeEntry, 'link'>
}

export const taskKeyOf = (props: TaskKeyOfProps) => {
  const { entry } = props

  const taskKey = entry.link ? extractTaskKey({ url: entry.link }) : null

  return taskKey
}
