import type { Sprint, SprintCadence } from '#/features/sprints/data/dto'
import { addDays, diffDays } from '#/shared/domain/dates'

export enum SprintPhase {
  Past = 'past',
  Current = 'current',
  Upcoming = 'upcoming',
}

export interface SprintPhaseProps {
  sprint: Pick<Sprint, 'startsOn' | 'endsOn'>
  today: string
}

export function sprintPhase(props: SprintPhaseProps): SprintPhase {
  const { sprint, today } = props

  const isUpcoming = today < sprint.startsOn
  if (isUpcoming) {
    return SprintPhase.Upcoming
  }

  const isPast = today > sprint.endsOn
  if (isPast) {
    return SprintPhase.Past
  }

  return SprintPhase.Current
}

/** Przedział dat włącznie (sprint, okres raportu). */
export interface DateSpan {
  startsOn: string
  endsOn: string
}

type Dated = DateSpan

export interface StartedSprintsProps<TSprint extends Dated> {
  sprints: ReadonlyArray<TSprint>
  today: string
  oldest?: string | null
}

/** Sprinty, które już się zaczęły, od najnowszego (opcjonalnie nie starsze niż `oldest`). */
export function startedSprints<TSprint extends Dated>(
  props: StartedSprintsProps<TSprint>,
): Array<TSprint> {
  const { sprints, today, oldest = null } = props

  return sprints
    .filter((sprint) => {
      const isVisible =
        sprint.startsOn <= today && (!oldest || sprint.endsOn >= oldest)

      return isVisible
    })
    .sort((left, right) => right.startsOn.localeCompare(left.startsOn))
}

export interface CurrentSprintProps<TSprint extends Dated> {
  sprints: ReadonlyArray<TSprint>
  today: string
}

/** Sprint, który trwa dziś (albo undefined). */
export const currentSprint = <TSprint extends Dated>(
  props: CurrentSprintProps<TSprint>,
) => {
  const { sprints, today } = props

  return sprints.find(
    (sprint) => sprintPhase({ sprint, today }) === SprintPhase.Current,
  )
}

export interface UpcomingSprintProps<TSprint extends Dated> {
  sprints: ReadonlyArray<TSprint>
  today: string
}

/** Najbliższy sprint, który się jeszcze nie zaczął. */
export const upcomingSprint = <TSprint extends Dated>(
  props: UpcomingSprintProps<TSprint>,
) => {
  const { sprints, today } = props

  return sprints
    .filter((sprint) => sprint.startsOn > today)
    .sort((left, right) => left.startsOn.localeCompare(right.startsOn))[0]
}

export interface RangesOverlapProps {
  span: DateSpan
  other: DateSpan
}

/** Czy dwa przedziały dat (włącznie) nachodzą na siebie — to samo co EXCLUDE w bazie. */
export function rangesOverlap(props: RangesOverlapProps) {
  const { span, other } = props

  return span.startsOn <= other.endsOn && other.startsOn <= span.endsOn
}

export interface SprintNameProps {
  pattern: string
  number: number
}

export function sprintName(props: SprintNameProps) {
  const { pattern, number } = props

  const isNInPattern = pattern.includes('{n}')

  const numberedName = isNInPattern
    ? pattern.replaceAll('{n}', String(number))
    : `${pattern} ${number}`

  return numberedName
}

export interface CadenceSprintProps {
  cadence: SprintCadence
  number: number
}

/** N-ty sprint kadencji (numerowany od 1 od daty kotwicy). */
export function cadenceSprint(props: CadenceSprintProps) {
  const { cadence, number } = props

  const startsOn = addDays({
    value: cadence.anchorDate,
    days: (number - 1) * cadence.lengthDays,
  })

  const name = sprintName({ pattern: cadence.namePattern, number })
  const endsOn = addDays({ value: startsOn, days: cadence.lengthDays - 1 })

  return {
    number,
    name,
    startsOn,
    endsOn,
  }
}

export interface CadenceNumberAtProps {
  cadence: SprintCadence
  day: string
}

/** Numer sprintu kadencji obejmującego dany dzień (0 = przed kotwicą). */
export function cadenceNumberAt(props: CadenceNumberAtProps): number {
  const { cadence, day } = props

  const offset = diffDays({ from: cadence.anchorDate, to: day })
  const isBeforeFirst = offset < 0
  if (isBeforeFirst) {
    return 0
  }

  return Math.floor(offset / cadence.lengthDays) + 1
}

export interface PreviewCadenceProps {
  cadence: SprintCadence
  today: string
  count?: number
}

/** Podgląd kolejnych sprintów od bieżącego (do formularza kadencji). */
export function previewCadence(props: PreviewCadenceProps) {
  const { cadence, today, count = 4 } = props

  const first = Math.max(1, cadenceNumberAt({ cadence, day: today }))

  return Array.from({ length: count }, (_unused, index) =>
    cadenceSprint({ cadence, number: first + index }),
  )
}

export interface MissingCadenceSprintsProps {
  cadence: SprintCadence
  existing: ReadonlyArray<Pick<Sprint, 'startsOn' | 'endsOn' | 'number'>>
  today: string
  ahead?: number
}

/**
 * Sprinty, które powinny istnieć dla kadencji: od pierwszego do bieżącego
 * plus `ahead` następnych (to robi job w tle w API przy auto_create).
 * Pomija sprinty kolidujące z już istniejącymi (np. utworzonymi ręcznie).
 */
export function missingCadenceSprints(props: MissingCadenceSprintsProps) {
  const { cadence, existing, today, ahead = 1 } = props

  if (!cadence.autoCreate) {
    return []
  }

  const last = Math.max(1, cadenceNumberAt({ cadence, day: today })) + ahead
  const out: Array<ReturnType<typeof cadenceSprint>> = []

  for (let index = 1; index <= last; index++) {
    const candidate = cadenceSprint({ cadence, number: index })
    const taken = existing.some((existingSprint) => {
      const clashes =
        existingSprint.number === index ||
        rangesOverlap({ span: existingSprint, other: candidate })

      return clashes
    })
    if (!taken) {
      out.push(candidate)
    }
  }

  return out
}

export interface SprintWorkingDaysProps {
  sprint: Pick<Sprint, 'startsOn' | 'endsOn'>
  workingDays: ReadonlyArray<number>
}

export function sprintWorkingDays(props: SprintWorkingDaysProps) {
  const { sprint, workingDays } = props

  const total = diffDays({ from: sprint.startsOn, to: sprint.endsOn }) + 1
  let count = 0

  for (let index = 0; index < total; index++) {
    const day = new Date(
      `${addDays({ value: sprint.startsOn, days: index })}T00:00:00Z`,
    ).getUTCDay()
    const isWorkingDay = workingDays.includes(day)
    if (isWorkingDay) {
      count++
    }
  }

  return count
}

export interface SprintOverviewProps<TSprint extends Dated> {
  sprints: ReadonlyArray<TSprint>
  today: string
  history: number
}

/**
 * Sprinty na stronie Sprinty: bieżący, ostatnie zakończone (najnowsze pierwsze, do
 * `history`) i najbliższy przyszły. `shown` = bieżący + zakończone, `from` = pierwszy
 * dzień najstarszego z nich, `lastDay` = ostatni dzień, dla którego potrzebne są dni wolne.
 */
export function sprintOverview<TSprint extends Dated>(
  props: SprintOverviewProps<TSprint>,
) {
  const { sprints, today, history } = props

  const started = startedSprints({ sprints, today })
  const current = started.find((sprint) => sprint.endsOn >= today)
  const past = started
    .filter((sprint) => sprint.endsOn < today)
    .slice(0, history)
  const upcoming = upcomingSprint({ sprints, today })
  const shown = current ? [current, ...past] : past

  const from = shown.at(-1)?.startsOn ?? today
  const lastDay = [...shown, upcoming]
    .filter((sprint) => sprint !== undefined)
    .reduce((max, sprint) => {
      const endsLater = sprint.endsOn > max

      const largerEndsOn = endsLater ? sprint.endsOn : max

      return largerEndsOn
    }, today)

  return {
    current,
    past,
    upcoming,
    shown,
    from,
    lastDay,
  }
}
