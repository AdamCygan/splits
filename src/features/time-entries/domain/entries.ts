import type { FieldRequirement, TaskType } from '#/features/task-types/data/dto'
import type {
  TimeEntry,
  TimeEntryInput,
} from '#/features/time-entries/data/dto'
import { isValidDate } from '#/shared/domain/dates'
import { TIME_RE } from '#/features/task-types/domain/rules'
import { fromMinutes, toMinutes } from '#/shared/domain/minutes'

/** Limity jak w bazie (tasks.title, tasks.external_url, time_entries.note). */
export const ENTRY_LIMITS = {
  title: 200,
  link: 2048,
  /** Notatka w Markdown (stare notatki miały limit 2000). */
  note: 20_000,
  overtimeNote: 1000,
  extensionNote: 1000,
  maxMinutes: 24 * 60,
  /** Estymata zadania: do 1000 godzin. */
  maxEstimate: 60_000,
} as const

/** Adres http(s) bez spacji: ta sama reguła w formularzach i na serwerze. */
export const URL_RE = /^https?:\/\/\S+$/i
export interface IsUrlProps {
  value: string
}

export const isUrl = ({ value }: IsUrlProps) => URL_RE.test(value.trim())
export interface SafeUrlProps {
  value: string | null | undefined
}

/** Adres do atrybutu href: tylko http(s). Inne schematy (javascript:, data:) dają undefined. */
export const safeUrl = ({ value }: SafeUrlProps) =>
  value && isUrl({ value }) ? value.trim() : undefined

export type EntryField =
  | 'title'
  | 'link'
  | 'time'
  | 'storyPoints'
  | 'note'
  | 'workDate'
  | 'overtime'
  | 'overtimeNote'
  | 'estimate'
  | 'extension'
  | 'extensionNote'
export type EntryIssueCode =
  | 'required'
  | 'too_long'
  | 'invalid_url'
  | 'time_order'
  | 'duration_range'
  | 'future'
  | 'over_duration'
  | 'running'
  | 'invalid'
export interface EntryIssue {
  field: EntryField
  code: EntryIssueCode
}

export { fromMinutes, toMinutes }

export interface MinutesBetweenProps {
  start: string
  end: string
}

/** Czas między godzinami w obrębie dnia; null, gdy koniec nie jest po początku. */
export function minutesBetween({
  start,
  end,
}: MinutesBetweenProps): number | null {
  const isInvalidTime = !TIME_RE.test(start) || !TIME_RE.test(end)
  if (isInvalidTime) {
    return null
  }

  const diff = toMinutes({ time: end }) - toMinutes({ time: start })

  return diff > 0 ? diff : null
}

export interface ParseDurationProps {
  raw: string
}

/**
 * Czas trwania wpisany przez człowieka: "90", "1:30", "1h 30m", "1,5h", "45 min".
 * Zwraca minuty albo null, gdy nie da się odczytać.
 */
export function parseDuration({ raw }: ParseDurationProps): number | null {
  const text = raw.trim().toLowerCase().replace(',', '.')
  if (!text) {
    return null
  }

  const isPlainMinutes = /^\d+$/.test(text)
  if (isPlainMinutes) {
    return Number(text)
  }

  const clock = text.match(/^(\d{1,2}):([0-5]\d)$/)
  if (clock) {
    return Number(clock[1]) * 60 + Number(clock[2])
  }

  const parts = text.match(
    /^(?:(\d+(?:\.\d+)?)\s*(?:h|godz|hours?)\s*)?(?:(\d+)\s*(?:m|min|minutes?)?)?$/,
  )
  const isUnparsable = !parts || (!parts[1] && !parts[2])
  if (isUnparsable) {
    return null
  }

  const minutes = Math.round(Number(parts[1] ?? 0) * 60 + Number(parts[2] ?? 0))

  return minutes > 0 ? minutes : null
}

interface NeedsProps {
  requirement: FieldRequirement
  value: string | null
}

const needs = ({ requirement, value }: NeedsProps) =>
  requirement === 'required' && !value?.trim()

type EntryTypeRules = Pick<
  TaskType,
  'linkRequirement' | 'descriptionRequirement' | 'storyPointsRequirement'
>

export interface ValidateEntryProps {
  input: TimeEntryInput
  type: EntryTypeRules
}

/**
 * Walidacja wpisu dla danego typu pracy. Te same reguły stosuje formularz,
 * źródło demo i API (FluentValidation + CHECK w bazie). Każde pole ma własną
 * funkcję; kolejność błędów odpowiada kolejności pól w formularzu.
 */
export function validateEntry({
  input,
  type,
}: ValidateEntryProps): Array<EntryIssue> {
  return [
    titleIssue({ input }),
    linkIssue({ input, type }),
    noteIssue({ input, type }),
    timeIssue({ input }),
    storyPointsIssue({ input, type }),
    workDateIssue({ input }),
    ...overtimeIssues({ input }),
    estimateIssue({ input }),
    ...extensionIssues({ input }),
  ].filter((issue): issue is EntryIssue => issue !== null)
}

interface TitleIssueProps {
  input: TimeEntryInput
}

function titleIssue({ input }: TitleIssueProps): EntryIssue | null {
  const title = input.title.trim()
  if (!title) {
    return { field: 'title', code: 'required' }
  }

  const isTitleTooLong = title.length > ENTRY_LIMITS.title

  return isTitleTooLong ? { field: 'title', code: 'too_long' } : null
}

interface LinkIssueProps {
  input: TimeEntryInput
  type: EntryTypeRules
}

function linkIssue({ input, type }: LinkIssueProps): EntryIssue | null {
  const isMissingLink = needs({
    requirement: type.linkRequirement,
    value: input.link,
  })
  if (isMissingLink) {
    return { field: 'link', code: 'required' }
  }

  const link = input.link?.trim() ?? ''
  if (!link) {
    return null
  }

  const isLinkTooLong = (input.link?.length ?? 0) > ENTRY_LIMITS.link
  if (isLinkTooLong) {
    return { field: 'link', code: 'too_long' }
  }

  const isInvalidLink = !URL_RE.test(link)

  return isInvalidLink ? { field: 'link', code: 'invalid_url' } : null
}

interface NoteIssueProps {
  input: TimeEntryInput
  type: EntryTypeRules
}

function noteIssue({ input, type }: NoteIssueProps): EntryIssue | null {
  const isMissingNote = needs({
    requirement: type.descriptionRequirement,
    value: input.note,
  })
  if (isMissingNote) {
    return { field: 'note', code: 'required' }
  }

  const isNoteTooLong = (input.note?.length ?? 0) > ENTRY_LIMITS.note

  return isNoteTooLong ? { field: 'note', code: 'too_long' } : null
}

interface TimeIssueProps {
  input: TimeEntryInput
}

function timeIssue({ input }: TimeIssueProps): EntryIssue | null {
  const { startTime, endTime, durationMinutes } = input
  // Timer: jest godzina startu, nie ma końca; czas liczy się do zatrzymania.
  if (input.running) {
    const isInvalidTimer =
      !startTime || !TIME_RE.test(startTime) || endTime !== null

    return isInvalidTimer ? { field: 'time', code: 'invalid' } : null
  }

  const hasTimeRange = startTime !== null || endTime !== null
  if (hasTimeRange) {
    const span =
      startTime && endTime
        ? minutesBetween({ start: startTime, end: endTime })
        : null
    const isInvalidRange = span === null
    if (isInvalidRange) {
      return { field: 'time', code: 'time_order' }
    }

    const isDurationMismatch = span !== durationMinutes

    return isDurationMismatch ? { field: 'time', code: 'invalid' } : null
  }

  const isInvalidDuration =
    !Number.isInteger(durationMinutes) ||
    durationMinutes < 1 ||
    durationMinutes > ENTRY_LIMITS.maxMinutes

  return isInvalidDuration ? { field: 'time', code: 'duration_range' } : null
}

interface StoryPointsIssueProps {
  input: TimeEntryInput
  type: EntryTypeRules
}

function storyPointsIssue({
  input,
  type,
}: StoryPointsIssueProps): EntryIssue | null {
  const { storyPoints } = input
  const hidesStoryPoints = type.storyPointsRequirement === 'hidden'
  if (hidesStoryPoints) {
    const hasStoryPoints = storyPoints !== null

    return hasStoryPoints ? { field: 'storyPoints', code: 'invalid' } : null
  }

  const isUnestimated = storyPoints === null
  if (isUnestimated) {
    const requiresStoryPoints = type.storyPointsRequirement === 'required'

    return requiresStoryPoints
      ? { field: 'storyPoints', code: 'required' }
      : null
  }

  const isOutOfRange = !(storyPoints > 0 && storyPoints <= 100)

  return isOutOfRange ? { field: 'storyPoints', code: 'invalid' } : null
}

interface WorkDateIssueProps {
  input: TimeEntryInput
}

function workDateIssue({ input }: WorkDateIssueProps): EntryIssue | null {
  const isInvalidDate = !isValidDate({ value: input.workDate })

  return isInvalidDate ? { field: 'workDate', code: 'invalid' } : null
}

interface OvertimeIssuesProps {
  input: TimeEntryInput
}

/** Nadgodziny: część czasu wpisu, zawsze z opisem; działający timer jeszcze nie ma czasu. */
function overtimeIssues({
  input,
}: OvertimeIssuesProps): Array<EntryIssue | null> {
  const overtime = input.overtimeMinutes
  const note = input.overtimeNote?.trim() ?? ''
  const hasNoOvertime = overtime === null
  if (hasNoOvertime) {
    return [note ? { field: 'overtime', code: 'required' } : null]
  }

  return [
    partIssue({ field: 'overtime', minutes: overtime, input }),
    noteForPartIssue({
      field: 'overtimeNote',
      note,
      limit: ENTRY_LIMITS.overtimeNote,
    }),
  ]
}

interface EstimateIssueProps {
  input: TimeEntryInput
}

function estimateIssue({ input }: EstimateIssueProps): EntryIssue | null {
  const estimate = input.estimateMinutes ?? null
  const hasNoEstimate = estimate === null
  if (hasNoEstimate) {
    return null
  }

  const isInvalidEstimate =
    !Number.isInteger(estimate) ||
    estimate < 1 ||
    estimate > ENTRY_LIMITS.maxEstimate

  return isInvalidEstimate ? { field: 'estimate', code: 'invalid' } : null
}

interface ExtensionIssuesProps {
  input: TimeEntryInput
}

/** Przedłużenie (np. spotkania): część czasu wpisu ponad plan, zawsze z powodem. */
function extensionIssues({
  input,
}: ExtensionIssuesProps): Array<EntryIssue | null> {
  const extension = input.extensionMinutes ?? null
  const note = input.extensionNote?.trim() ?? ''
  const hasNoExtension = extension === null
  if (hasNoExtension) {
    return [note ? { field: 'extension', code: 'required' } : null]
  }

  return [
    partIssue({ field: 'extension', minutes: extension, input }),
    noteForPartIssue({
      field: 'extensionNote',
      note,
      limit: ENTRY_LIMITS.extensionNote,
    }),
  ]
}

interface PartIssueProps {
  field: 'overtime' | 'extension'
  minutes: number
  input: TimeEntryInput
}

/** Nadgodziny i przedłużenie: dodatnia liczba minut, nie więcej niż cały wpis. */
function partIssue({
  field,
  minutes,
  input,
}: PartIssueProps): EntryIssue | null {
  if (input.running) {
    return { field, code: 'running' }
  }

  const isInvalidMinutes = !Number.isInteger(minutes) || minutes < 1
  if (isInvalidMinutes) {
    return { field, code: 'invalid' }
  }

  const isLongerThanEntry = minutes > input.durationMinutes

  return isLongerThanEntry ? { field, code: 'over_duration' } : null
}

interface NoteForPartIssueProps {
  field: 'overtimeNote' | 'extensionNote'
  note: string
  limit: number
}

function noteForPartIssue({
  field,
  note,
  limit,
}: NoteForPartIssueProps): EntryIssue | null {
  if (!note) {
    return { field, code: 'required' }
  }

  const isNoteTooLong = note.length > limit

  return isNoteTooLong ? { field, code: 'too_long' } : null
}

export interface IsFutureStartProps {
  startTime: string
  nowTime: string
}

/** Start timera nie może być w przyszłości (porównanie w obrębie dnia, 'HH:MM'). */
export function isFutureStart({ startTime, nowTime }: IsFutureStartProps) {
  return (
    TIME_RE.test(startTime) &&
    toMinutes({ time: startTime }) > toMinutes({ time: nowTime })
  )
}

export interface StartedAtForProps {
  startTime: string
  nowTime: string
  now?: Date
}

/** Moment startu (ISO) dla godziny startu podanej dziś: teraz minus różnica minut. */
export function startedAtFor({
  startTime,
  nowTime,
  now = new Date(),
}: StartedAtForProps) {
  const back = Math.max(
    0,
    toMinutes({ time: nowTime }) - toMinutes({ time: startTime }),
  )
  const at = new Date(now)

  at.setSeconds(0, 0)

  return new Date(at.getTime() - back * 60_000).toISOString()
}

export interface StoppableEntry {
  workDate: string
  startTime: string | null
  startedAt: string | null
}

export interface StoppedValuesProps {
  entry: StoppableEntry
  today: string
  nowTime: string
  now?: Date
}

/**
 * Wartości po zatrzymaniu timera. Ten sam dzień: koniec = teraz (minimum 1 minuta).
 * Po północy: zostaje sam czas trwania (maks. 24 h), bo przedział 'HH:MM' nie mieści dwóch dni.
 */
export function stoppedValues({
  entry,
  today,
  nowTime,
  now = new Date(),
}: StoppedValuesProps) {
  const start = entry.startTime ?? nowTime
  const isStartInFuture =
    today === entry.workDate &&
    toMinutes({ time: nowTime }) > toMinutes({ time: start })
  if (isStartInFuture) {
    const durationMinutes =
      toMinutes({ time: nowTime }) - toMinutes({ time: start })

    return {
      running: false,
      startTime: start,
      endTime: nowTime,
      durationMinutes,
    }
  }

  const canEndLater =
    today === entry.workDate && toMinutes({ time: start }) < 24 * 60 - 1
  if (canEndLater) {
    const end = fromMinutes({ minutes: toMinutes({ time: start }) + 1 })

    return {
      running: false,
      startTime: start,
      endTime: end,
      durationMinutes: 1,
    }
  }

  const elapsed = entry.startedAt
    ? Math.round((now.getTime() - Date.parse(entry.startedAt)) / 60_000)
    : 1

  const durationMinutes = Math.min(
    ENTRY_LIMITS.maxMinutes,
    Math.max(1, elapsed),
  )

  return {
    running: false,
    startTime: null,
    endTime: null,
    durationMinutes,
  }
}

export interface ElapsedSecondsProps {
  startedAt: string | null
  now?: number
}

/** Sekundy od startu timera (do licznika na ekranie). */
export function elapsedSeconds({
  startedAt,
  now = Date.now(),
}: ElapsedSecondsProps) {
  return startedAt
    ? Math.max(0, Math.floor((now - Date.parse(startedAt)) / 1000))
    : 0
}

export interface WithExtensionProps {
  entry: TimeEntry
  extension: number | null
  reason: string | null
}

/**
 * Wpis z nowym przedłużeniem. Plan = czas bez przedłużenia; nowy czas = plan + przedłużenie.
 * Wpis z godzinami przesuwa koniec; gdy wyszedłby poza północ, zostaje sam czas trwania.
 */
export function withExtension({
  entry,
  extension,
  reason,
}: WithExtensionProps): TimeEntryInput {
  const planned = entry.durationMinutes - (entry.extensionMinutes ?? 0)
  const duration = planned + (extension ?? 0)
  const start =
    entry.startTime && entry.endTime
      ? toMinutes({ time: entry.startTime })
      : null
  const fits = start !== null && start + duration <= 23 * 60 + 59

  const startTime = fits ? entry.startTime : null
  const endTime = fits ? fromMinutes({ minutes: start + duration }) : null
  const extensionNote = extension === null ? null : reason

  return {
    taskTypeId: entry.taskTypeId,
    projectId: entry.projectId,
    title: entry.title,
    link: entry.link,
    storyPoints: entry.storyPoints,
    workDate: entry.workDate,
    startTime,
    endTime,
    durationMinutes: duration,
    note: entry.note,
    overtimeMinutes: entry.overtimeMinutes,
    overtimeNote: entry.overtimeNote,
    estimateMinutes: entry.estimateMinutes,
    extensionMinutes: extension,
    extensionNote,
    running: false,
  }
}

/** Działający timer widziany przez wpis dopisywany w trakcie jego pracy. */
export interface RunningSession {
  workDate: string
  startTime: string | null
  running: boolean
}

/** Wpis z godzinami, np. spotkanie 8:30–8:40 dopisane o 9:00. */
export interface TimedSpan {
  workDate: string
  startTime: string | null
  endTime: string | null
}

/** Jak podzielić działający timer: sesja przed wpisem i wznowienie po nim (albo pauza). */
export interface Interruption {
  /** Sesja zadania do początku wpisu; null, gdy wpis zaczął się razem z timerem i już się skończył. */
  before: { startTime: string; endTime: string; durationMinutes: number } | null
  /**
   * Od której godziny timer liczy dalej (koniec wpisu). Null = wpis jeszcze trwa (np. daily
   * kliknięte na początku spotkania): zadanie zostaje wstrzymane i wraca przyciskiem „Kontynuuj”.
   */
  resumeAt: string | null
}

/** Spotkanie kliknięte najwyżej tyle przed startem też wstrzymuje zadanie (wychodzisz na daily). */
const EARLY_START_MINUTES = 10

export interface InterruptionOfProps {
  session: RunningSession
  span: TimedSpan
  nowTime: string
}

/**
 * Wpis dopisany w trakcie działającego timera. Nie da się robić dwóch rzeczy naraz, więc:
 *  - wpis już zakończony (zadanie od 7:00, spotkanie 8:30–8:40 dopisane o 9:00): zadanie dostaje
 *    pauzę na czas wpisu i liczy dalej od jego końca,
 *  - wpis trwający albo zaraz się zaczynający (daily 9:30–9:45 kliknięte o 9:30): zadanie zostaje
 *    wstrzymane od początku spotkania (albo od teraz, gdy klikasz wcześniej).
 * Null, gdy wpis nie dotyczy działającej sesji.
 */
export function interruptionOf({
  session,
  span,
  nowTime,
}: InterruptionOfProps): Interruption | null {
  const { startTime: sessionStart } = session
  const { startTime: spanStart, endTime: spanEnd } = span
  const hasTimes =
    sessionStart !== null && spanStart !== null && spanEnd !== null
  const isSameRunningDay = session.running && session.workDate === span.workDate
  const isUnrelated = !hasTimes || !isSameRunningDay
  if (isUnrelated) {
    return null
  }

  const sessionFrom = toMinutes({ time: sessionStart })
  const from = toMinutes({ time: spanStart })
  const to = toMinutes({ time: spanEnd })
  const now = toMinutes({ time: nowTime })
  const isValidSpan = from >= sessionFrom && to > from
  if (!isValidSpan) {
    return null
  }

  const isOver = to <= now
  if (isOver) {
    const beforeMinutes = from - sessionFrom

    const before =
      beforeMinutes > 0
        ? {
            startTime: sessionStart,
            endTime: spanStart,
            durationMinutes: beforeMinutes,
          }
        : null

    return {
      before,
      resumeAt: spanEnd,
    }
  }

  const isFarAhead = from > now + EARLY_START_MINUTES
  if (isFarAhead) {
    return null
  }

  const pauseAt = Math.max(sessionFrom + 1, Math.min(from, now))

  return {
    before: {
      startTime: sessionStart,
      endTime: fromMinutes({ minutes: pauseAt }),
      durationMinutes: pauseAt - sessionFrom,
    },
    resumeAt: null,
  }
}

/** Wpis z tego samego dnia, który może nachodzić na edytowany. */
export interface NeighbourEntry {
  id: string
  title: string
  startTime: string | null
  endTime: string | null
  running: boolean
}

/** Edytowany wpis po zmianie: działający kończy się „teraz”. */
export interface EditedSpan {
  id: string
  startTime: string
  endTime: string
}

/** Nowe godziny sąsiada, który nachodził na edytowany wpis. */
export interface TrimmedNeighbour {
  id: string
  title: string
  startTime: string
  endTime: string
  durationMinutes: number
}

export interface TrimNeighboursProps {
  edited: EditedSpan
  neighbours: ReadonlyArray<NeighbourEntry>
}

/**
 * Edycja godzin wpisu przycina sąsiadów, na których zaczyna nachodzić: przesunięcie startu na
 * wcześniej skraca koniec poprzedniego zadania (praca 9:00–10:00, bieżące przestawione na 9:30
 * → poprzednie 9:00–9:30), a późniejszy koniec skraca początek następnego. Wpisy w całości
 * przykryte albo przykrywające edytowany zostają bez zmian (nic nie znika po cichu), tak samo
 * działający timer i wpisy bez godzin.
 */
export function trimNeighbours({
  edited,
  neighbours,
}: TrimNeighboursProps): Array<TrimmedNeighbour> {
  const from = toMinutes({ time: edited.startTime })
  const to = toMinutes({ time: edited.endTime })
  const trimmed: Array<TrimmedNeighbour> = []

  for (const neighbour of neighbours) {
    const { startTime, endTime } = neighbour
    const isComparable =
      neighbour.id !== edited.id &&
      !neighbour.running &&
      startTime !== null &&
      endTime !== null
    if (!isComparable) {
      continue
    }

    const start = toMinutes({ time: startTime })
    const end = toMinutes({ time: endTime })
    const overlapsItsEnd = start < from && from < end && end <= to
    const overlapsItsStart = from <= start && start < to && to < end
    if (overlapsItsEnd) {
      trimmed.push({
        id: neighbour.id,
        title: neighbour.title,
        startTime,
        endTime: edited.startTime,
        durationMinutes: from - start,
      })
    } else if (overlapsItsStart) {
      trimmed.push({
        id: neighbour.id,
        title: neighbour.title,
        startTime: edited.endTime,
        endTime,
        durationMinutes: end - to,
      })
    }
  }

  return trimmed
}
