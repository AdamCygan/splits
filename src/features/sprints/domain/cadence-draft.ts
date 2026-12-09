import type { SprintCadence } from '#/features/sprints/data/dto'
import { startOfWeek, todayIn } from '#/shared/domain/dates'

export const PRESETS = [7, 14, 21, 28] as const

export type LengthChoice = '7' | '14' | '21' | '28' | 'custom'

// ---------------------------------------------------------------- harmonogram

interface ScheduleDraft {
  length: LengthChoice
  customDays: string
  anchorDate: string
  namePattern: string
  autoCreate: boolean
}

export interface ToDraftProps {
  cadence: SprintCadence | null
  defaultPattern: string
}

export function toDraft({
  cadence,
  defaultPattern,
}: ToDraftProps): ScheduleDraft {
  const today = todayIn()
  const days = cadence?.lengthDays ?? 14

  const length = (PRESETS as ReadonlyArray<number>).includes(days)
    ? (String(days) as LengthChoice)
    : 'custom'
  const customDays = String(days)
  const anchorDate =
    cadence?.anchorDate ?? startOfWeek({ value: today, weekStartsOn: 1 })
  const namePattern = cadence?.namePattern ?? defaultPattern
  const autoCreate = cadence?.autoCreate ?? true

  return {
    length,
    customDays,
    anchorDate,
    namePattern,
    autoCreate,
  }
}
