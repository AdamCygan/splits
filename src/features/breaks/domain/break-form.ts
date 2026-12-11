import { TIME_RE } from '#/features/task-types/domain/rules'
import {
  minutesBetween,
  parseDuration,
} from '#/features/time-entries/domain/entries'

export interface BreakDraft {
  /** Czas trwania („30”, „1:15”), gdy nie podano godzin. */
  duration: string
  from: string
  to: string
}

export interface BreakDraftResult {
  /** Czy przerwa jest opisana godzinami od–do (a nie samym czasem trwania). */
  hasTimes: boolean
  minutes: number | null
  /** Błąd do pokazania: złe godziny albo zły czas trwania. */
  error: 'times' | 'duration' | null
}

/** Ręcznie dodawana przerwa: godziny od–do mają pierwszeństwo przed czasem trwania. */
export function readBreakDraft(props: BreakDraft): BreakDraftResult {
  const { duration, from, to } = props

  const hasTimes = from.trim() !== '' || to.trim() !== ''
  const matchesTIMEREAndMatchesTIMERE = TIME_RE.test(from) && TIME_RE.test(to)

  const between = matchesTIMEREAndMatchesTIMERE
    ? minutesBetween({ start: from, end: to })
    : null
  const minutes = hasTimes ? between : parseDuration({ raw: duration })
  const isGapMissing = between === null || between < 1
  const isDurationOutOfRange = minutes === null || minutes < 1 || minutes > 1440

  const error = hasTimes
    ? isGapMissing
      ? 'times'
      : null
    : isDurationOutOfRange
      ? 'duration'
      : null

  return { hasTimes, minutes, error }
}
