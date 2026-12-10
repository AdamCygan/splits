import type { SpScaleStep } from '#/features/story-points/data/dto'
import type { TaskType } from '#/features/task-types/data/dto'
import type {
  TimeEntry,
  TimeEntryInput,
  TimerStartInput,
} from '#/features/time-entries/data/dto'
import { TimeInputMode } from '#/features/settings/data/dto'
import {
  fromMinutes,
  minutesBetween,
  parseDuration,
  toMinutes,
} from '#/features/time-entries/domain/entries'
import { FieldRequirement } from '#/features/task-types/domain/work-types'

/**
 * Model formularza wpisu (warstwa M w MVVM): stan szkicu i czyste przejścia między
 * stanami. Bez Reacta i bez sieci, więc każde przejście ma test jednostkowy.
 */

/** Timer = start bez godziny końca; zatrzymuje się później jednym kliknięciem. */
export enum TimerMode {
  Timer = 'timer',
}

/** Tryb formularza: zapisane w typie wpisu wprowadzanie czasu albo timer. */
export type DraftMode = TimeInputMode | TimerMode

/** Zadanie z wyszukiwarki albo palety do wpisania w formularz (`key` zmienia się przy każdym wyborze). */
export interface EntryPrefill {
  key: number
  entry?: TimeEntry
  title?: string
  mode?: DraftMode
}

export interface Draft {
  taskTypeId: string
  title: string
  link: string
  mode: DraftMode
  start: string
  end: string
  duration: string
  storyPoints: string
  projectId: string
  note: string
  /** Nadgodziny włączone: część czasu wpisu była po godzinach. */
  overtime: boolean
  /** Czas nadgodzin w tych samych formatach co czas trwania ("90", "1h 30m"). */
  overtimeDuration: string
  overtimeNote: string
  /** Estymata całego zadania w tych samych formatach co czas ("4h", "90"); '' = brak. */
  estimate: string
  /** Przedłużenie ustawiane przyciskiem „Przedłużyło się” na liście; formularz je zachowuje. */
  extensionMinutes: number | null
  extensionNote: string | null
}

export const QUICK_DURATIONS = [15, 30, 45, 60, 90, 120]

const LAST_MINUTE = 23 * 60 + 59

export interface NowRoundedProps {
  at?: Date
}

/** Teraz, zaokrąglone w dół do 5 minut (minuty od północy, czas lokalny przeglądarki). */
export function nowRounded({ at = new Date() }: NowRoundedProps = {}) {
  return Math.floor((at.getHours() * 60 + at.getMinutes()) / 5) * 5
}

export interface SpDefaultProps {
  type: TaskType | undefined
}

/** SP zaznaczone na start dla typu pracy; '' = bez SP. */
export function spDefault({ type }: SpDefaultProps) {
  const ignoresStoryPoints =
    !type || type.storyPointsRequirement === FieldRequirement.Hidden
  if (ignoresStoryPoints) {
    return ''
  }

  return type.defaultStoryPoints === null ? '' : String(type.defaultStoryPoints)
}

export interface InitialDraftProps {
  entry: TimeEntry | null
  type: TaskType | undefined
  now?: number
}

/** Szkic z istniejącego wpisu (edycja) albo pusty dla typu pracy (nowy wpis). */
export function initialDraft({
  entry,
  type,
  now = nowRounded(),
}: InitialDraftProps): Draft {
  if (entry) {
    const link = entry.link ?? ''
    const modeValue = entry.running
      ? TimerMode.Timer
      : entry.startTime
        ? TimeInputMode.Range
        : TimeInputMode.Duration
    const startValue = entry.startTime ?? ''
    const endValue = entry.endTime ?? ''
    const duration = String(entry.durationMinutes)
    const storyPoints =
      entry.storyPoints === null ? '' : String(entry.storyPoints)
    const projectId = entry.projectId ?? ''
    const note = entry.note ?? ''
    const overtime = entry.overtimeMinutes !== null
    const overtimeDuration =
      entry.overtimeMinutes === null ? '' : String(entry.overtimeMinutes)
    const overtimeNote = entry.overtimeNote ?? ''
    const estimate =
      entry.estimateMinutes === null ? '' : String(entry.estimateMinutes)

    return {
      taskTypeId: entry.taskTypeId,
      title: entry.title,
      link,
      mode: modeValue,
      start: startValue,
      end: endValue,
      duration,
      storyPoints,
      projectId,
      note,
      overtime,
      overtimeDuration,
      overtimeNote,
      estimate,
      extensionMinutes: entry.extensionMinutes,
      extensionNote: entry.extensionNote,
    }
  }

  const end = Math.max(30, now)

  const taskTypeId = type?.id ?? ''
  const title = type?.defaultTitle ?? ''
  const modeValue = type?.defaultTimeInput ?? TimeInputMode.Duration
  const startValue = fromMinutes({ minutes: end - 30 })
  const endValue = fromMinutes({ minutes: end })
  const storyPoints = spDefault({ type })

  return {
    taskTypeId,
    title,
    link: '',
    mode: modeValue,
    start: startValue,
    end: endValue,
    duration: '',
    storyPoints,
    projectId: '',
    note: '',
    overtime: false,
    overtimeDuration: '',
    overtimeNote: '',
    estimate: '',
    extensionMinutes: null,
    extensionNote: null,
  }
}

export interface CopyDraftProps {
  source: TimeEntry
}

/**
 * Szkic kopii: opis zadania, notatka i czas; bez nadgodzin i przedłużenia (dotyczą
 * oryginału). Wpis z godzinami dostaje kolejny przedział: od końca oryginału, tyle samo.
 */
export function copyDraft({ source }: CopyDraftProps): Draft {
  const base = initialDraft({ entry: source, type: undefined })
  const timed = source.startTime !== null && source.endTime !== null
  const start = timed ? toMinutes({ time: source.endTime! }) : 0
  const end = Math.min(start + source.durationMinutes, LAST_MINUTE)

  const modeValue =
    timed && end > start ? TimeInputMode.Range : TimeInputMode.Duration
  const startValue = timed ? fromMinutes({ minutes: start }) : ''
  const endValue = timed ? fromMinutes({ minutes: end }) : ''

  return {
    ...base,
    mode: modeValue,
    start: startValue,
    end: endValue,
    overtime: false,
    overtimeDuration: '',
    overtimeNote: '',
    extensionMinutes: null,
    extensionNote: null,
  }
}

export interface DraftMinutesProps {
  draft: Draft
}

/** Minuty z bieżącego trybu czasu (null = jeszcze nie da się policzyć). */
export function draftMinutes({ draft }: DraftMinutesProps) {
  const isTimerMode = draft.mode === TimerMode.Timer
  if (isTimerMode) {
    return null
  }

  return draft.mode === TimeInputMode.Range
    ? minutesBetween({ start: draft.start, end: draft.end })
    : parseDuration({ raw: draft.duration })
}

export interface OvertimeOfProps {
  draft: Draft
}

/**
 * Nadgodziny z formularza. Wyłączone albo timer = brak nadgodzin.
 * Puste pole czasu przy włączonych nadgodzinach = cały czas wpisu.
 */
export function overtimeOf({
  draft,
}: OvertimeOfProps): Pick<TimeEntryInput, 'overtimeMinutes' | 'overtimeNote'> {
  const skipsOvertime = !draft.overtime || draft.mode === TimerMode.Timer
  if (skipsOvertime) {
    return { overtimeMinutes: null, overtimeNote: null }
  }

  const minutes = draft.overtimeDuration.trim()
    ? (parseDuration({ raw: draft.overtimeDuration }) ?? -1)
    : (draftMinutes({ draft }) ?? -1)

  return { overtimeMinutes: minutes, overtimeNote: draft.overtimeNote }
}

export interface ToInputProps {
  draft: Draft
  workDate: string
  spRequirement: TaskType['storyPointsRequirement']
}

/** Szkic → dane do API (walidacja w domain/entries sprawdza je tak samo jak serwer). */
export function toInput({
  draft,
  workDate,
  spRequirement,
}: ToInputProps): TimeEntryInput {
  const minutes = draftMinutes({ draft }) ?? 0

  const projectId = draft.projectId || null
  const title = draft.title.trim()
  const link = draft.link.trim() || null
  const storyPoints =
    spRequirement === FieldRequirement.Hidden || draft.storyPoints === ''
      ? null
      : Number(draft.storyPoints)
  const startTime =
    draft.mode === TimeInputMode.Duration ? null : draft.start || null
  const endTime = draft.mode === TimeInputMode.Range ? draft.end || null : null
  const durationMinutes = draft.mode === TimerMode.Timer ? 0 : minutes
  const note = draft.note.trim() ? draft.note : null
  const estimateMinutes = draft.estimate.trim()
    ? (parseDuration({ raw: draft.estimate }) ?? -1)
    : null
  const extensionMinutes =
    draft.mode === TimerMode.Timer ? null : draft.extensionMinutes
  const extensionNote =
    draft.mode === TimerMode.Timer ? null : draft.extensionNote
  const running = draft.mode === TimerMode.Timer

  return {
    taskTypeId: draft.taskTypeId,
    projectId,
    title,
    link,
    storyPoints,
    workDate,
    startTime,
    endTime,
    durationMinutes,
    note,
    ...overtimeOf({ draft }),
    estimateMinutes,
    extensionMinutes,
    extensionNote,
    running,
  }
}

export interface ToTimerInputProps {
  input: TimeEntryInput
}

/** Dane wpisu → start timera (bez końca, czasu trwania, nadgodzin i przedłużenia). */
export function toTimerInput({ input }: ToTimerInputProps): TimerStartInput {
  const {
    endTime: _end,
    durationMinutes: _min,
    running: _run,
    overtimeMinutes: _overtime,
    overtimeNote: _overtimeNote,
    extensionMinutes: _extension,
    extensionNote: _extensionNote,
    ...rest
  } = input

  const startTime = input.startTime ?? ''

  return { ...rest, startTime }
}

export interface WithTypeProps {
  draft: Draft
  next: TaskType
  editing: boolean
  previous?: TaskType
}

/** Zmiana typu pracy: tryb czasu z typu (gdy nic jeszcze nie wpisano) i domyślne SP (nowy wpis). */
export function withType({
  draft,
  next,
  editing,
  previous,
}: WithTypeProps): Draft {
  // Tytuł wpisany ręcznie zostaje; pusty albo domyślny z poprzedniego typu zmienia się na domyślny nowego.
  const isTitleTyped =
    draft.title.trim() !== '' && draft.title !== previous?.defaultTitle
  const keepsTitle = editing || isTitleTyped

  const title = keepsTitle ? draft.title : next.defaultTitle
  const modeValue =
    isTitleTyped || draft.duration ? draft.mode : next.defaultTimeInput
  const storyPoints = editing ? draft.storyPoints : spDefault({ type: next })

  return {
    ...draft,
    taskTypeId: next.id,
    title,
    mode: modeValue,
    storyPoints,
  }
}

export interface WithModeOptions {
  now: string
  entryStart?: string | null
}

export interface WithModeProps {
  draft: Draft
  mode: DraftMode
  options: WithModeOptions
}

/**
 * Zmiana sposobu podania czasu: timer zaczyna od teraz (albo od startu edytowanego
 * wpisu), a „czas trwania” przejmuje policzone już minuty z godzin.
 */
export function withMode({ draft, mode, options }: WithModeProps): Draft {
  const minutes = draftMinutes({ draft })

  const startValue =
    mode === TimerMode.Timer && draft.mode !== TimerMode.Timer
      ? (options.entryStart ?? options.now)
      : draft.start
  const duration =
    mode === TimeInputMode.Duration && !draft.duration && minutes
      ? String(minutes)
      : draft.duration

  return {
    ...draft,
    mode,
    start: startValue,
    duration,
  }
}

export interface WithQuickLogOptions {
  now: string
  editing: boolean
  /** Typ wybrany przed szybkim wpisem (jego domyślny tytuł ustępuje domyślnemu nowego). */
  previous?: TaskType
}

export interface WithQuickLogProps {
  draft: Draft
  type: TaskType
  minutes: number | TimerMode.Timer
  options: WithQuickLogOptions
}

/** Szybki wpis z menu typu: typ i czas trwania (albo timer od teraz). */
export function withQuickLog({
  draft,
  type,
  minutes,
  options,
}: WithQuickLogProps): Draft {
  const typed = withType({
    draft,
    next: type,
    editing: options.editing,
    previous: options.previous,
  })

  return minutes === TimerMode.Timer
    ? { ...typed, mode: TimerMode.Timer, start: options.now }
    : { ...typed, mode: TimeInputMode.Duration, duration: String(minutes) }
}

export interface WithPrefillOptions {
  timerAllowed: boolean
  now: string
}

export interface WithPrefillProps {
  draft: Draft
  prefill: EntryPrefill
  options: WithPrefillOptions
}

/**
 * Wybór z wyszukiwarki lub palety. Całe zadanie: tytuł, typ, link, projekt, SP
 * i estymata (czas zostaje). Sam tytuł i tryb (z palety): timer tylko, gdy wolno.
 */
export function withPrefill({
  draft,
  prefill,
  options,
}: WithPrefillProps): Draft {
  const entry = prefill.entry
  if (!entry) {
    const mode =
      prefill.mode === TimerMode.Timer && !options.timerAllowed
        ? TimeInputMode.Duration
        : prefill.mode

    return {
      ...draft,
      ...(prefill.title !== undefined ? { title: prefill.title } : {}),
      ...(mode ? { mode } : {}),
      ...(mode === TimerMode.Timer ? { start: options.now } : {}),
    }
  }

  const link = entry.link ?? ''
  const projectId = entry.projectId ?? ''
  const storyPoints =
    entry.storyPoints === null ? '' : String(entry.storyPoints)
  const estimate =
    entry.estimateMinutes === null ? '' : String(entry.estimateMinutes)

  return {
    ...draft,
    taskTypeId: entry.taskTypeId,
    title: entry.title,
    link,
    projectId,
    storyPoints,
    estimate,
  }
}

export interface AfterSaveProps {
  draft: Draft
  type: TaskType | undefined
}

/**
 * Szkic po zapisie nowego wpisu: zostaje typ, projekt i tryb, a następny wpis
 * z godzinami zaczyna się tam, gdzie skończył się poprzedni (+30 min).
 */
export function afterSave({ draft, type }: AfterSaveProps): Draft {
  const fresh = initialDraft({ entry: null, type })
  const continues = draft.mode === TimeInputMode.Range && draft.end !== ''

  const startValue = continues ? draft.end : fresh.start
  const endValue = continues
    ? fromMinutes({
        minutes: Math.min(toMinutes({ time: draft.end }) + 30, 23 * 60 + 55),
      })
    : fresh.end

  return {
    ...fresh,
    taskTypeId: draft.taskTypeId,
    projectId: draft.projectId,
    mode: draft.mode,
    start: startValue,
    end: endValue,
  }
}

export interface AfterTimerStartProps {
  draft: Draft
  type: TaskType | undefined
}

/** Szkic po starcie timera: zostaje typ i projekt, następny wpis jako czas trwania. */
export function afterTimerStart({ draft, type }: AfterTimerStartProps): Draft {
  return {
    ...initialDraft({ entry: null, type }),
    taskTypeId: draft.taskTypeId,
    projectId: draft.projectId,
    mode: TimeInputMode.Duration,
  }
}

export interface TimeModesForProps {
  entry: TimeEntry | null
  timerAllowed: boolean
}

/** Dostępne sposoby podania czasu: timer tylko dla nowego wpisu dziś albo działającego. */
export function timeModesFor({
  entry,
  timerAllowed,
}: TimeModesForProps): ReadonlyArray<DraftMode> {
  if (entry) {
    return entry.running
      ? [TimerMode.Timer, TimeInputMode.Range]
      : [TimeInputMode.Range, TimeInputMode.Duration]
  }

  return timerAllowed
    ? [TimeInputMode.Range, TimeInputMode.Duration, TimerMode.Timer]
    : [TimeInputMode.Range, TimeInputMode.Duration]
}

export interface ScaleWithValueProps {
  scale: ReadonlyArray<SpScaleStep>
  points: number | null
}

/** Skala z dodaną wartością wpisu, gdy skala zmieniła się po jego zapisaniu. */
export function scaleWithValue({
  scale,
  points,
}: ScaleWithValueProps): Array<SpScaleStep> {
  const isKnownPoints =
    points === null ||
    scale.some((spScaleStep) => spScaleStep.points === points)
  if (isKnownPoints) {
    return [...scale]
  }

  return [...scale, { id: 'current', points, maxMinutes: 0 }].sort(
    (left, right) => left.points - right.points,
  )
}
