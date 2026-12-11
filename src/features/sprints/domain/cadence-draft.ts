import type { SprintCadence } from '#/features/sprints/data/dto'
import { startOfWeek, todayIn } from '#/shared/domain/dates'

export const PRESETS = [7, 14, 21, 28] as const

export enum LengthChoice {
  Days7 = '7',
  Days14 = '14',
  Days21 = '21',
  Days28 = '28',
  Custom = 'custom',
}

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

export function toDraft(props: ToDraftProps): ScheduleDraft {
  const { cadence, defaultPattern } = props

  const today = todayIn()
  const days = cadence?.lengthDays ?? 14

  const isDaysInPRESETS = (PRESETS as ReadonlyArray<number>).includes(days)

  const length = isDaysInPRESETS
    ? (String(days) as LengthChoice)
    : LengthChoice.Custom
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
