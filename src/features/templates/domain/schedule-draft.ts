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

export function scheduleDraft(props: ScheduleDraftProps): ScheduleDraft {
  const { schedule } = props

  const hasSchedule = schedule.length > 0

  const shared = hasSchedule ? sameTime({ schedule }) : DEFAULT_TIME

  const enabled = schedule.length > 0
  const days = hasSchedule ? schedule.map((slot) => slot.day) : [1, 2, 3, 4, 5]
  const noShared = shared === null

  const mode = noShared ? ScheduleMode.Each : ScheduleMode.Same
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

export function scheduleFromDraft(
  props: ScheduleFromDraftProps,
): TemplateSchedule {
  const { draft } = props

  if (!draft.enabled) {
    return []
  }

  return [...draft.days]
    .sort((left, right) => left - right)
    .map((day) => {
      const isSame = draft.mode === ScheduleMode.Same

      const time = isSame ? draft.time : (draft.times[day] ?? draft.time)

      return {
        day,
        time: time,
      }
    })
}

export interface ScheduleErrorMessages {
  daysError: string
  timeError: string
}

export interface ScheduleErrorsProps {
  draft: ScheduleDraft
  scheduleErrorMessages: ScheduleErrorMessages
}

export interface OkProps {
  time: string | undefined
}

export function scheduleErrors(props: ScheduleErrorsProps) {
  const { draft, scheduleErrorMessages } = props

  if (!draft.enabled) {
    return { days: null, time: null, dayTimes: {} }
  }

  const ok = (props: OkProps) => {
    const { time } = props

    return !!time && /^\d{2}:\d{2}$/.test(time)
  }

  const isEach = draft.mode === ScheduleMode.Each

  const dayTimes: Partial<Record<number, string>> = isEach
    ? Object.fromEntries(
        draft.days
          .filter((day) => !ok({ time: draft.times[day] ?? draft.time }))
          .map((day) => [day, scheduleErrorMessages.timeError]),
      )
    : {}

  const noDays = draft.days.length === 0

  const days = noDays ? scheduleErrorMessages.daysError : null
  const isSameTimeInvalid =
    draft.mode === ScheduleMode.Same && !ok({ time: draft.time })

  const timeValue = isSameTimeInvalid ? scheduleErrorMessages.timeError : null

  return {
    days,
    time: timeValue,
    dayTimes,
  }
}
