import type { TaskType } from '#/features/task-types/data/dto'
import type { TimeEntry } from '#/features/time-entries/data/dto'
import type { WorkBreak } from '#/features/breaks/data/dto'
import { toMinutes } from '#/features/time-entries/domain/entries'
import { groupTasks, taskGroupKey } from '#/features/reports/domain/report'
import type { TaskRow } from '#/features/reports/domain/report'
import { WorkKind } from '#/features/task-types/domain/work-types'

/** Przedział w minutach od północy. */
export interface MinuteRange {
  start: number
  end: number
}

/** Rodzaj odcinka na osi dnia. */
export enum DayBlockKind {
  Work = 'work',
  Break = 'break',
}

/** Odcinek na osi dnia: sesja pracy albo przerwa, w minutach od północy. */
export interface DayBlock {
  id: string
  kind: DayBlockKind
  start: number
  end: number
  minutes: number
  taskTypeId: string | null
  title: string
  /** Klucz zadania (jak w raporcie), żeby oś i lista zadań mówiły o tym samym. */
  taskKey: string | null
}

/** Wpis bez godzin: pokazany pod osią dnia zamiast na niej. */
export interface UntimedEntry {
  id: string
  title: string
  taskTypeId: string
  minutes: number
  taskKey: string
}

export interface DayTypeMinutes {
  taskTypeId: string
  minutes: number
}

export interface DaySummary {
  minutes: number
  /** Praca bez spotkań. */
  focusMinutes: number
  meetingMinutes: number
  meetings: number
  overtimeMinutes: number
  extensionMinutes: number
  breakMinutes: number
  breaks: number
  /** Najdłuższy ciągły odcinek pracy bez spotkania i przerwy (wpisy z godzinami). */
  longestFocus: number
  /** Ile razy w ciągu dnia praca przeskoczyła na inne zadanie (wpisy z godzinami). */
  switches: number
  /** Wpisy bez godzin (sam czas trwania) nie mają miejsca na osi. */
  untimedMinutes: number
  /** Te wpisy osobno (np. spotkania dopisane samym czasem), żeby było je widać pod osią. */
  untimed: Array<UntimedEntry>
  /** Pierwszy start i ostatni koniec dnia (minuty od północy); null = brak godzin. */
  span: MinuteRange | null
  blocks: Array<DayBlock>
  tasks: Array<TaskRow>
  byType: Array<DayTypeMinutes>
}

export interface DaySummaryProps {
  entries: ReadonlyArray<TimeEntry>
  breaks: ReadonlyArray<WorkBreak>
  types: ReadonlyArray<Pick<TaskType, 'id' | 'kind' | 'storyPointsRequirement'>>
}

interface ExtendRunProps {
  run: MinuteRange | null
  dayBlock: DayBlock
}

/** Skupienie trwa dalej, gdy następny blok pracy zaczyna się najpóźniej 5 minut po końcu poprzedniego. */
const extendRun = (props: ExtendRunProps): MinuteRange => {
  const { run, dayBlock } = props

  const continuesRun = run !== null && dayBlock.start - run.end <= 5

  const extended = continuesRun
    ? { start: run.start, end: Math.max(run.end, dayBlock.end) }
    : { start: dayBlock.start, end: dayBlock.end }

  return extended
}

export interface SumProps {
  list: ReadonlyArray<Pick<TimeEntry, 'durationMinutes'>>
}

/**
 * Podsumowanie jednego dnia: sumy, oś godzin (praca i przerwy), zadania i podział na typy.
 * `entries` i `breaks` są z tego samego dnia; spotkania rozpoznajemy po rodzaju typu pracy.
 */
export function daySummary(props: DaySummaryProps): DaySummary {
  const { entries, breaks, types } = props

  const kind = new Map(types.map((type) => [type.id, type.kind]))
  const isMeeting = (timeEntry: TimeEntry) =>
    kind.get(timeEntry.taskTypeId) === WorkKind.Meeting
  const tasks = groupTasks({ entries, types }).sort(
    (left, right) =>
      right.minutes - left.minutes || left.title.localeCompare(right.title),
  )

  const sum = (props: SumProps) => {
    const { list } = props

    return list.reduce((total, entry) => total + entry.durationMinutes, 0)
  }

  const meetings = entries.filter(isMeeting)

  const timed = (timeEntry: Pick<TimeEntry, 'startTime' | 'endTime'>) =>
    timeEntry.startTime !== null && timeEntry.endTime !== null
  const blocks: Array<DayBlock> = [
    ...entries.filter(timed).map((timeEntry) => ({
      id: timeEntry.id,
      kind: DayBlockKind.Work,
      start: toMinutes({ time: timeEntry.startTime! }),
      end: Math.max(
        toMinutes({ time: timeEntry.endTime! }),
        toMinutes({ time: timeEntry.startTime! }),
      ),
      minutes: timeEntry.durationMinutes,
      taskTypeId: timeEntry.taskTypeId,
      title: timeEntry.title,
      taskKey: taskGroupKey({ entry: timeEntry }),
    })),
    ...breaks.filter(timed).map((workBreak) => ({
      id: workBreak.id,
      kind: DayBlockKind.Break,
      start: toMinutes({ time: workBreak.startTime! }),
      end: Math.max(
        toMinutes({ time: workBreak.endTime! }),
        toMinutes({ time: workBreak.startTime! }),
      ),
      minutes: workBreak.durationMinutes,
      taskTypeId: null,
      title: '',
      taskKey: null,
    })),
  ].sort((left, right) => left.start - right.start || left.end - right.end)

  // Ciągła praca bez spotkań: sąsiednie sesje (do 5 min odstępu) sklejamy w jeden odcinek.
  let longestFocus = 0
  let run: MinuteRange | null = null
  let switches = 0
  let previousTask: string | null = null

  for (const dayBlock of blocks) {
    const focus =
      dayBlock.kind === DayBlockKind.Work &&
      kind.get(dayBlock.taskTypeId ?? '') !== WorkKind.Meeting
    if (focus) {
      run = extendRun({ run, dayBlock })
      longestFocus = Math.max(longestFocus, run.end - run.start)
    } else {
      run = null
    }

    const isWorkBlock = dayBlock.kind === DayBlockKind.Work
    if (isWorkBlock) {
      const isTaskSwitch =
        previousTask !== null && dayBlock.taskKey !== previousTask
      if (isTaskSwitch) {
        switches += 1
      }

      previousTask = dayBlock.taskKey
    }
  }

  const perType = new Map<string, number>()

  for (const timeEntry of entries) {
    perType.set(
      timeEntry.taskTypeId,
      (perType.get(timeEntry.taskTypeId) ?? 0) + timeEntry.durationMinutes,
    )
  }

  const byType = [...perType]
    .map(([taskTypeId, minutes]) => ({ taskTypeId, minutes }))
    .sort((left, right) => right.minutes - left.minutes)

  const minutesValue = sum({ list: entries })
  const focusMinutes = sum({ list: entries }) - sum({ list: meetings })
  const meetingMinutes = sum({ list: meetings })
  const overtimeMinutes = entries.reduce(
    (accumulator, timeEntry) => accumulator + (timeEntry.overtimeMinutes ?? 0),
    0,
  )
  const extensionMinutes = entries.reduce(
    (accumulator, timeEntry) => accumulator + (timeEntry.extensionMinutes ?? 0),
    0,
  )
  const breakMinutes = sum({ list: breaks })
  const untimedMinutes = sum({
    list: entries.filter((timeEntry) => !timed(timeEntry)),
  })
  const untimed = entries
    .filter((timeEntry) => !timed(timeEntry))
    .map((timeEntry) => ({
      id: timeEntry.id,
      title: timeEntry.title,
      taskTypeId: timeEntry.taskTypeId,
      minutes: timeEntry.durationMinutes,
      taskKey: taskGroupKey({ entry: timeEntry }),
    }))
    .sort((left, right) => right.minutes - left.minutes)
  const hasBlocks = blocks.length > 0

  const span = hasBlocks
    ? {
        start: Math.min(...blocks.map((dayBlock) => dayBlock.start)),
        end: Math.max(...blocks.map((dayBlock) => dayBlock.end)),
      }
    : null

  return {
    minutes: minutesValue,
    focusMinutes,
    meetingMinutes,
    meetings: meetings.length,
    overtimeMinutes,
    extensionMinutes,
    breakMinutes,
    breaks: breaks.length,
    longestFocus,
    switches,
    untimedMinutes,
    untimed,
    span,
    blocks,
    tasks,
    byType,
  }
}

export interface TimelineAxisProps {
  span: MinuteRange
}

/**
 * Oś dnia: pełne godziny od początku do końca pracy (co najmniej godzina), znaczniki
 * co 1, 2 albo 3 godziny (zależnie od długości dnia) i pozycja minuty w procentach.
 */
export function timelineAxis(props: TimelineAxisProps) {
  const { span } = props

  const from = Math.floor(span.start / 60) * 60
  const to = Math.max(from + 60, Math.ceil(span.end / 60) * 60)
  const hours = (to - from) / 60
  const isOverTwelveHours = hours > 12
  const isOverEightHours = hours > 8

  const step = isOverTwelveHours ? 3 : isOverEightHours ? 2 : 1

  const ticks = Array.from(
    { length: Math.floor(hours / step) + 1 },
    (_unused, index) => from + index * step * 60,
  )
  const percentAt = (minute: number) => ((minute - from) / (to - from)) * 100
  const at = (fraction: number) => from + fraction * (to - from)

  return {
    from,
    to,
    ticks,
    /** Pozycja minuty dnia na osi (0–100%). */
    x: percentAt,
    /** Minuta dnia w miejscu ułamka szerokości osi (0–1). */
    at,
  }
}

export interface BlockIndexAtProps {
  blocks: ReadonlyArray<MinuteRange>
  minute: number
}

/**
 * Indeks odcinka osi, w który trafia minuta (−1 = przerwa między odcinkami). Gdy odcinki
 * zachodzą na siebie (spotkanie w trakcie sesji), wygrywa późniejszy, bo jest rysowany na wierzchu.
 */
export function blockIndexAt(props: BlockIndexAtProps) {
  const { blocks, minute } = props

  for (let index = blocks.length - 1; index >= 0; index -= 1) {
    const { start, end } = blocks.at(index)!
    const isInside = minute >= start && minute <= end
    if (isInside) {
      return index
    }
  }

  return -1
}

export interface SessionsOfTaskProps<TEntry extends TimeEntry> {
  entries: ReadonlyArray<TEntry>
  key: string
}

/** Sesje zadania od najwcześniejszej; wpisy bez godzin na końcu. */
export const sessionsOfTask = <TEntry extends TimeEntry>(
  props: SessionsOfTaskProps<TEntry>,
): Array<TEntry> => {
  const { entries, key } = props

  return entries
    .filter((timeEntry) => taskGroupKey({ entry: timeEntry }) === key)
    .sort((left, right) =>
      (left.startTime ?? '99').localeCompare(right.startTime ?? '99'),
    )
}
