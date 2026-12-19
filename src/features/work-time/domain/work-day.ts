import { fromMinutes, toMinutes } from '#/shared/domain/minutes'
import { WorkSessionKind } from '../data/dto'

/** Przedział w minutach od północy (koniec bez tej minuty). */
export interface MinuteSpan {
  start: number
  end: number
}

/** Luki krótsze niż tyle minut (przejście między zadaniami) nie trafiają na listę. */
export const GAP_MINIMUM_MINUTES = 5

const DAY_END = 24 * 60

/** Sesja czasu pracy w kształcie potrzebnym do liczenia (DTO albo wiersz z bazy). */
export interface WorkSpanSource {
  startTime: string
  endTime: string | null
  running: boolean
  /** Brak = zwykłe godziny. */
  kind?: WorkSessionKind
}

/** Wpis albo przerwa: z godzinami da się je położyć na osi, bez godzin liczy się tylko czas. */
export interface CoverSource {
  startTime: string | null
  endTime: string | null
  durationMinutes: number
  running: boolean
}

export interface WorkDay {
  /** Suma czasu pracy (sesje połączone, bez podwójnego liczenia nakładek). */
  workMinutes: number
  /** Ile z czasu pracy pokrywają wpisy i przerwy z godzinami. */
  coveredMinutes: number
  /** Wpisy i przerwy bez godzin: liczą się do sumy, ale nie mają miejsca na osi. */
  untimedMinutes: number
  /** Czas pracy, który nie trafił do żadnego wpisu ani przerwy. */
  unloggedMinutes: number
  /** Wpisy z godzinami poza czasem pracy (np. zadanie przed „Zacznij pracę”). */
  outsideMinutes: number
  /** Sesje czasu pracy połączone w ciągłe odcinki. */
  work: Array<MinuteSpan>
  /** Nieprzypisane odcinki czasu pracy, od najwcześniejszego (od GAP_MINIMUM_MINUTES). */
  gaps: Array<MinuteSpan>
  /** Nadgodziny poza zwykłymi godzinami (połączone). */
  overtime: Array<MinuteSpan>
  overtimeMinutes: number
}

export interface WorkDayProps {
  sessions: ReadonlyArray<WorkSpanSource>
  /** Wpisy i przerwy z tego dnia. */
  covers: ReadonlyArray<CoverSource>
  /** Bieżąca minuta dnia dla dzisiaj (trwające sesje i timery kończą się „teraz”); null dla innych dni. */
  now: number | null
}

export interface MergeProps {
  spans: ReadonlyArray<MinuteSpan>
}

/** Łączy nakładające się i stykające odcinki; wynik posortowany. */
export function merge(props: MergeProps): Array<MinuteSpan> {
  const { spans } = props

  const sorted = spans
    .filter((span) => span.end > span.start)
    .sort((left, right) => left.start - right.start)
  const merged: Array<MinuteSpan> = []

  for (const span of sorted) {
    const last = merged.at(-1)
    const touchesLast = last !== undefined && span.start <= last.end
    if (touchesLast) {
      last.end = Math.max(last.end, span.end)
    } else {
      merged.push({ ...span })
    }
  }

  return merged
}

export interface SubtractProps {
  from: ReadonlyArray<MinuteSpan>
  remove: ReadonlyArray<MinuteSpan>
}

/** Część odcinków `from`, której nie pokrywa żaden z `remove` (oba zbiory połączone). */
export function subtract(props: SubtractProps): Array<MinuteSpan> {
  const { from, remove } = props

  const removed = merge({ spans: remove })
  const rest: Array<MinuteSpan> = []

  for (const span of merge({ spans: from })) {
    let cursor = span.start

    for (const cut of removed) {
      const isBeforeSpan = cut.end <= cursor
      const isAfterSpan = cut.start >= span.end
      if (isBeforeSpan) {
        continue
      }

      if (isAfterSpan) {
        break
      }

      const hasPieceBeforeCut = cut.start > cursor
      if (hasPieceBeforeCut) {
        rest.push({ start: cursor, end: cut.start })
      }

      cursor = Math.max(cursor, cut.end)
    }

    const hasTail = cursor < span.end
    if (hasTail) {
      rest.push({ start: cursor, end: span.end })
    }
  }

  return rest
}

export interface LengthProps {
  spans: ReadonlyArray<MinuteSpan>
}

/** Suma długości odcinków (bez łączenia: podaj już połączone). */
export const length = (props: LengthProps) => {
  const { spans } = props

  return spans.reduce((sum, span) => sum + span.end - span.start, 0)
}

interface OpenEndProps {
  now: number | null
}

/** Koniec trwającej sesji albo timera: „teraz” dla dzisiaj, koniec dnia dla dnia minionego. */
const openEnd = (props: OpenEndProps) => {
  const { now } = props

  const end = now ?? DAY_END

  return end
}

interface WorkSpanOfProps {
  session: WorkSpanSource
  now: number | null
}

function workSpanOf(props: WorkSpanOfProps): MinuteSpan {
  const { session, now } = props

  const start = toMinutes({ time: session.startTime })
  const isOpen = session.running || session.endTime === null
  const end = isOpen
    ? openEnd({ now })
    : toMinutes({ time: session.endTime ?? session.startTime })

  return { start, end }
}

interface CoverSpanOfProps {
  cover: CoverSource
  now: number | null
}

/** Odcinek wpisu albo przerwy z godzinami; null = sam czas trwania. */
function coverSpanOf(props: CoverSpanOfProps): MinuteSpan | null {
  const { cover, now } = props

  const startTime = cover.startTime
  if (!startTime) {
    return null
  }

  const start = toMinutes({ time: startTime })
  const endTime = cover.endTime
  const savedEnd = endTime ? toMinutes({ time: endTime }) : null
  const isRunning = cover.running && savedEnd === null
  const end = isRunning ? openEnd({ now }) : savedEnd
  const hasEnd = end !== null
  const span = hasEnd ? { start, end } : null

  return span
}

/**
 * Dzień z czasem pracy: ile czasu było w pracy, ile z niego trafiło do wpisów i przerw,
 * a gdzie (od–do) czas uciekł bez wpisu. Wpisy bez godzin zmniejszają sumę nieprzypisanego
 * czasu, ale nie zasłaniają konkretnej luki, bo nie wiadomo, kiedy były.
 */
export function workDay(props: WorkDayProps): WorkDay {
  const { sessions, covers, now } = props

  const work = merge({
    spans: sessions.map((session) => workSpanOf({ session, now })),
  })
  const regular = sessions.filter(
    (session) => session.kind !== WorkSessionKind.Overtime,
  )
  const overtimeSessions = sessions.filter(
    (session) => session.kind === WorkSessionKind.Overtime,
  )
  const overtime = subtract({
    from: overtimeSessions.map((session) => workSpanOf({ session, now })),
    remove: regular.map((session) => workSpanOf({ session, now })),
  })
  const timed: Array<MinuteSpan> = []
  let untimedMinutes = 0

  for (const cover of covers) {
    const span = coverSpanOf({ cover, now })
    if (span) {
      timed.push(span)
    } else {
      untimedMinutes += cover.durationMinutes
    }
  }

  const covered = merge({ spans: timed })
  const workMinutes = length({ spans: work })
  const uncovered = subtract({ from: work, remove: covered })
  const uncoveredMinutes = length({ spans: uncovered })
  const coveredMinutes = workMinutes - uncoveredMinutes
  const outsideMinutes = length({
    spans: subtract({ from: covered, remove: work }),
  })
  const unloggedMinutes = Math.max(0, uncoveredMinutes - untimedMinutes)
  const overtimeMinutes = length({ spans: overtime })
  const gaps = uncovered.filter(
    (span) => span.end - span.start >= GAP_MINIMUM_MINUTES,
  )

  return {
    workMinutes,
    coveredMinutes,
    untimedMinutes,
    unloggedMinutes,
    outsideMinutes,
    work,
    gaps,
    overtime,
    overtimeMinutes,
  }
}

/** Stałe godziny pracy z ustawień ('HH:MM'). */
export interface WorkSchedule {
  start: string
  end: string
}

/** Zapisana sesja czasu pracy (DTO) w kształcie potrzebnym do planu dnia. */
export interface SavedWorkSession extends WorkSpanSource {
  id: string
  kind: WorkSessionKind
}

export interface PlannedDayProps {
  saved: ReadonlyArray<SavedWorkSession>
  schedule: WorkSchedule | null
  /** Dzień roboczy z ustawień, który nie jest dniem wolnym (urlop, święto). */
  isWorkingDay: boolean
  /** Bieżąca minuta dla dzisiaj; null dla dni minionych. */
  now: number | null
}

export interface PlannedDay {
  /** Sesje do policzenia dnia: zapisane albo stałe godziny, plus nadgodziny. */
  sessions: Array<WorkSpanSource>
  /** Stałe godziny liczą się w tym dniu (nie zastąpiły ich zapisane zwykłe godziny). */
  usesSchedule: boolean
  /** Dziś przed początkiem stałych godzin: dzień jeszcze się nie zaczął. */
  beforeSchedule: boolean
  /** Koniec dnia pracy razem z nadgodzinami: od tej minuty doliczają się kolejne nadgodziny. */
  overtimeFrom: number | null
}

interface EndOfProps {
  session: WorkSpanSource
}

const endOf = (props: EndOfProps) => {
  const { session } = props

  const endTime = session.endTime
  const end = endTime ? toMinutes({ time: endTime }) : null

  return end
}

/**
 * Plan dnia: w dzień roboczy stałe godziny liczą się same, dopóki nie zapiszesz innych
 * zwykłych godzin („Inaczej dziś”). Nadgodziny dochodzą zawsze. Dziś stałe godziny trwają do teraz.
 */
export function plannedDay(props: PlannedDayProps): PlannedDay {
  const { saved, schedule, isWorkingDay, now } = props

  const regular = saved.filter(
    (session) => session.kind === WorkSessionKind.Regular,
  )
  const overtime = saved.filter(
    (session) => session.kind === WorkSessionKind.Overtime,
  )
  const hasSavedRegular = regular.length > 0
  const usesSchedule = schedule !== null && isWorkingDay && !hasSavedRegular
  const planned: Array<WorkSpanSource> = []
  let beforeSchedule = false
  let scheduleEnd: number | null = null

  if (usesSchedule) {
    const start = toMinutes({ time: schedule.start })
    const end = toMinutes({ time: schedule.end })
    const isOver = now === null || now >= end

    beforeSchedule = now !== null && now <= start
    scheduleEnd = end

    if (isOver) {
      planned.push({
        startTime: schedule.start,
        endTime: schedule.end,
        running: false,
      })
    } else if (!beforeSchedule) {
      planned.push({ startTime: schedule.start, endTime: null, running: true })
    }
  }

  const ends = [...regular, ...overtime]
    .map((session) => endOf({ session }))
    .filter((end) => end !== null)
  const hasScheduleEnd = scheduleEnd !== null
  const allEnds = hasScheduleEnd ? [...ends, scheduleEnd!] : ends
  const hasEnds = allEnds.length > 0
  const overtimeFrom = hasEnds ? Math.max(...allEnds) : null

  return {
    sessions: [...regular, ...planned, ...overtime],
    usesSchedule,
    beforeSchedule,
    overtimeFrom,
  }
}

/** Ostatnia minuta dnia, do której można dopisać nadgodziny. */
const LAST_MINUTE = DAY_END - 1

export interface OvertimeChange {
  /** Sesja nadgodzin do przedłużenia; null = nowa. */
  id: string | null
  startTime: string
  endTime: string
}

export interface ExtendOvertimeProps {
  saved: ReadonlyArray<SavedWorkSession>
  from: number
  /** Do której minuty (np. from + 30 albo teraz). */
  until: number
}

/**
 * Szybkie nadgodziny: przedłuża nadgodziny kończące się na `from` albo dodaje nowe od `from`.
 * Kolejne „+30 min” wydłużają tę samą sesję zamiast mnożyć krótkie kawałki.
 */
export function extendOvertime(
  props: ExtendOvertimeProps,
): OvertimeChange | null {
  const { saved, from, until } = props

  const end = Math.min(until, LAST_MINUTE)
  const isEmpty = end <= from
  if (isEmpty) {
    return null
  }

  const endTime = fromMinutes({ minutes: end })
  const touching = saved.find(
    (session) =>
      session.kind === WorkSessionKind.Overtime && endOf({ session }) === from,
  )
  if (touching) {
    return { id: touching.id, startTime: touching.startTime, endTime }
  }

  const startTime = fromMinutes({ minutes: from })

  return { id: null, startTime, endTime }
}
