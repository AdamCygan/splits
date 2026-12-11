import { maxOf } from '#/shared/domain/numbers'
import type { TimeEntry } from '#/features/time-entries/data/dto'
import { taskGroupKey } from '#/features/reports/domain/report'

/**
 * Zadanie złożone z sesji: wpisy o tym samym kluczu (link albo typ + tytuł) to jedno
 * zadanie. Tu jest jedno źródło prawdy dla „ostatnia sesja”, „ile czasu w sumie”,
 * „czy zakończone” — używają go wyszukiwarki, lista „Do dokończenia”, Zadania i paleta.
 */
export interface TaskAggregate {
  key: string
  /** Najświeższa sesja: z niej startuje „Kontynuuj”, z niej bierzemy tytuł i link. */
  latest: TimeEntry
  sessions: Array<TimeEntry>
  workedMinutes: number
  lastDate: string
  finished: boolean
  running: boolean
}

export interface IsLaterSessionProps {
  entry: TimeEntry
  otherEntry: TimeEntry
}

/** Czy sesja `a` jest późniejsza od `b`: dzień, potem godzina startu, potem kolejność dodania. */
export const isLaterSession = (props: IsLaterSessionProps) => {
  const { entry, otherEntry } = props

  const daysDiffer = entry.workDate !== otherEntry.workDate
  const startsDiffer = (entry.startTime ?? '') !== (otherEntry.startTime ?? '')

  const isLater = daysDiffer
    ? entry.workDate > otherEntry.workDate
    : startsDiffer
      ? (entry.startTime ?? '') > (otherEntry.startTime ?? '')
      : entry.createdAt > otherEntry.createdAt

  return isLater
}

export interface GroupEntriesByTaskProps {
  entries: ReadonlyArray<TimeEntry>
}

/** Sesje pogrupowane po zadaniu, w kolejności pierwszego wystąpienia. */
export function groupEntriesByTask(
  props: GroupEntriesByTaskProps,
): Map<string, Array<TimeEntry>> {
  const { entries } = props

  const groups = new Map<string, Array<TimeEntry>>()

  for (const timeEntry of entries) {
    const key = taskGroupKey({ entry: timeEntry })
    const list = groups.get(key)
    if (list) {
      list.push(timeEntry)
    } else {
      groups.set(key, [timeEntry])
    }
  }

  return groups
}

export interface AggregateTasksProps {
  entries: ReadonlyArray<TimeEntry>
}

/** Zadania z sesji, od ostatnio ruszanego. */
export function aggregateTasks(
  props: AggregateTasksProps,
): Array<TaskAggregate> {
  const { entries } = props

  return [...groupEntriesByTask({ entries })]
    .map(([key, sessions]) => {
      const latest = sessions.reduce((accumulator, timeEntry) => {
        const isEntryLater = isLaterSession({
          entry: timeEntry,
          otherEntry: accumulator,
        })

        const laterEntry = isEntryLater ? timeEntry : accumulator

        return laterEntry
      })

      const workedMinutes = sessions.reduce(
        (accumulator, timeEntry) => accumulator + timeEntry.durationMinutes,
        0,
      )
      const finished = sessions.some(
        (timeEntry) => timeEntry.finishedAt !== null,
      )
      const runningValue = sessions.some((timeEntry) => timeEntry.running)

      return {
        key,
        latest,
        sessions,
        workedMinutes,
        lastDate: latest.workDate,
        finished,
        running: runningValue,
      }
    })
    .sort((left, right) => {
      const isLeftLater = isLaterSession({
        entry: left.latest,
        otherEntry: right.latest,
      })

      const order = isLeftLater ? -1 : 1

      return order
    })
}

/** Zadanie na liście dnia: sesje chronologicznie i fakty pokazywane na karcie. */
export interface DayTaskGroup {
  key: string
  /** Sesje od najwcześniejszej (wpisy bez godzin na końcu). */
  sessions: Array<TimeEntry>
  /** Ostatnio dodana sesja: z niej tytuł, link i „Kontynuuj”. */
  latest: TimeEntry
  running: TimeEntry | undefined
  /** Wstrzymane, gdy nic nie trwa, a któraś sesja ma pauzę. */
  paused: boolean
  /** Czas zakończonych sesji (działająca dolicza się w widoku co sekundę). */
  doneMinutes: number
  /** SP zadania: największa wartość z sesji (kilka sesji to wciąż jedno zadanie). */
  storyPoints: number | null
  /** Estymata zadania: największa podana w sesjach. */
  estimateMinutes: number | null
}

export interface DayTaskGroupsProps {
  entries: ReadonlyArray<TimeEntry>
}

export interface OrderProps {
  timeEntry: TimeEntry
}

export interface LastAddedProps {
  list: ReadonlyArray<TimeEntry>
}

/**
 * Wpisy dnia pogrupowane w zadania (ten sam link albo typ i tytuł). Sesje w zadaniu idą
 * chronologicznie, a zadania od ostatnio ruszanego (działające na górze).
 */
export function dayTaskGroups(props: DayTaskGroupsProps): Array<DayTaskGroup> {
  const { entries } = props

  const order = (props: OrderProps) => {
    const { timeEntry } = props

    return `${timeEntry.startTime ?? '99:99'}|${timeEntry.createdAt}`
  }

  const lastAdded = (props: LastAddedProps) => {
    const { list } = props

    return list.reduce((max, timeEntry) => {
      const isNewer = timeEntry.createdAt > max

      const largerCreatedAt = isNewer ? timeEntry.createdAt : max

      return largerCreatedAt
    }, '')
  }

  return [...groupEntriesByTask({ entries })]
    .map(([key, list]) => {
      const sessions = [...list].sort((left, right) =>
        order({ timeEntry: left }).localeCompare(order({ timeEntry: right })),
      )
      const running = sessions.find((timeEntry) => timeEntry.running)

      const latestValue = sessions.at(-1)!
      const paused = !running && sessions.some((timeEntry) => timeEntry.paused)
      const doneMinutes = sessions.reduce(
        (accumulator, timeEntry) => accumulator + timeEntry.durationMinutes,
        0,
      )
      const storyPoints = maxOf({
        values: sessions.map((timeEntry) => timeEntry.storyPoints),
      })
      const estimateMinutes = maxOf({
        values: sessions.map((timeEntry) => timeEntry.estimateMinutes),
      })
      const addedAt = lastAdded({ list: sessions })

      return {
        key,
        sessions,
        latest: latestValue,
        running,
        paused,
        doneMinutes,
        storyPoints,
        estimateMinutes,
        addedAt,
      }
    })
    .sort(
      (left, right) =>
        Number(Boolean(right.running)) - Number(Boolean(left.running)) ||
        right.addedAt.localeCompare(left.addedAt),
    )
    .map(({ addedAt: _addedAt, ...group }) => group)
}
