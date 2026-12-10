import type { TemplateSchedule } from '#/features/templates/data/dto'
import { sameTime } from '#/features/templates/domain/schedule'

/** Jedna godzina dla wszystkich dni albo osobna na każdy dzień. */
export enum ScheduleMode {
  Same = 'same',
  Each = 'each',
}

/** Formularz harmonogramu: włączony?, dni, jedna godzina albo osobna na każdy dzień. */
export interface ScheduleDraft {
  enabled: boolean
  days: Array<number>
  mode: ScheduleMode
  time: string
  times: Partial<Record<number, string>>
}

const DEFAULT_TIME = '09:30'

export interface ScheduleDraftProps {
  schedule: TemplateSchedule
}

export function scheduleDraft({ schedule }: ScheduleDraftProps): ScheduleDraft {
  const shared = schedule.length > 0 ? sameTime({ schedule }) : DEFAULT_TIME

  const enabled = schedule.length > 0
  const days =
    schedule.length > 0 ? schedule.map((slot) => slot.day) : [1, 2, 3, 4, 5]
  const mode = shared === null ? ScheduleMode.Each : ScheduleMode.Same
  const time = shared ?? schedule[0]?.time ?? DEFAULT_TIME
  const times = Object.fromEntries(
    schedule.map((slot) => [slot.day, slot.time]),
  )

  return {
    enabled,
    days,
    mode,
    time,
    times,
  }
}

export interface ScheduleFromDraftProps {
  draft: ScheduleDraft
}

export function scheduleFromDraft({
  draft,
}: ScheduleFromDraftProps): TemplateSchedule {
  if (!draft.enabled) {
    return []
  }

  return [...draft.days]
    .sort((left, right) => left - right)
    .map((day) => ({
      day,
      time:
        draft.mode === ScheduleMode.Same
          ? draft.time
          : (draft.times[day] ?? draft.time),
    }))
}

export interface ScheduleErrorMessages {
  daysError: string
  timeError: string
}

export interface ScheduleErrorsProps {
  draft: ScheduleDraft
  scheduleErrorMessages: ScheduleErrorMessages
}

export function scheduleErrors({
  draft,
  scheduleErrorMessages,
}: ScheduleErrorsProps) {
  if (!draft.enabled) {
    return { days: null, time: null, dayTimes: {} }
  }

  interface OkProps {
    time: string | undefined
  }

  const ok = ({ time }: OkProps) => !!time && /^\d{2}:\d{2}$/.test(time)
  const dayTimes: Partial<Record<number, string>> =
    draft.mode === ScheduleMode.Each
      ? Object.fromEntries(
          draft.days
            .filter((day) => !ok({ time: draft.times[day] ?? draft.time }))
            .map((day) => [day, scheduleErrorMessages.timeError]),
        )
      : {}

  const days = draft.days.length === 0 ? scheduleErrorMessages.daysError : null
  const timeValue =
    draft.mode === ScheduleMode.Same && !ok({ time: draft.time })
      ? scheduleErrorMessages.timeError
      : null

  return {
    days,
    time: timeValue,
    dayTimes,
  }
}
