import type { Project } from '#/features/projects/data/dto'
import type { QuickTemplate } from '#/features/templates/data/dto'
import type { TaskType } from '#/features/task-types/data/dto'
import type {
  TimeEntryInput,
  TimerStartInput,
} from '#/features/time-entries/data/dto'
import {
  fromMinutes,
  minutesBetween,
  toMinutes,
} from '#/features/time-entries/domain/entries'
import { spForType } from '#/features/reports/domain/report'
import type { ScheduledMeeting } from './schedule'
import { FieldRequirement } from '#/features/task-types/domain/work-types'

/** Jak zapisać szablon: gotowy wpis albo start timera. */
export enum TemplatePlanKind {
  Entry = 'entry',
  Timer = 'timer',
}

/** Co użytkownik dopowiada w oknie przed zapisem szablonu. */
export interface TemplateChoice {
  projectId: string | null
  link: string | null
  note: string | null
  /** Czas wpisu podany w oknie (dzień z przeszłości, a szablon nie ma czasu). */
  minutes: number | null
}

export interface TemplateNeedsProps {
  template: QuickTemplate
  type: TaskType | undefined
  projects: ReadonlyArray<Project>
  isToday: boolean
}

/** Czego brakuje, żeby szablon zapisał wpis jednym kliknięciem. */
export function templateNeeds(props: TemplateNeedsProps) {
  const { template, type, projects, isToday } = props

  const project = template.askProject && projects.length > 0
  const durationValue = !isToday && template.defaultDurationMinutes === null
  const link = type?.linkRequirement === FieldRequirement.Required
  const note = type?.descriptionRequirement === FieldRequirement.Required

  return {
    project,
    // Szablon bez czasu włącza timer, a timer działa tylko dziś: wcześniej trzeba podać czas.
    duration: durationValue,
    link,
    note,
  }
}

export interface TemplateNeedsDialogProps {
  needs: ReturnType<typeof templateNeeds>
  scheduled: boolean
}

/** Czy szablon trzeba najpierw uzupełnić w oknie (spotkanie z harmonogramu ma już godziny). */
export function templateNeedsDialog(props: TemplateNeedsDialogProps) {
  const { needs, scheduled } = props

  return (
    needs.project || needs.link || needs.note || (needs.duration && !scheduled)
  )
}

export interface DefaultChoiceProps {
  template: QuickTemplate
}

/** Wybór bez okna: projekt z szablonu, reszta pusta. */
export const defaultChoice = (props: DefaultChoiceProps): TemplateChoice => {
  const { template } = props

  return {
    projectId: template.projectId,
    link: null,
    note: null,
    minutes: null,
  }
}

export interface EntryTemplatePlan {
  kind: TemplatePlanKind.Entry
  input: TimeEntryInput
}

export interface TimerTemplatePlan {
  kind: TemplatePlanKind.Timer
  input: TimerStartInput
}

/** Jak zapisać szablon: gotowy wpis albo start timera (szablon bez czasu, dziś). */
export type TemplatePlan = EntryTemplatePlan | TimerTemplatePlan

export interface TemplatePlanOptions {
  workDate: string
  now: string
  at?: ScheduledMeeting
  /**
   * Działa timer innego zadania: szablon z czasem (np. „Quick sync, 15 min”) właśnie się
   * skończył, więc dostaje godziny kończące się teraz, a zadanie z timerem pauzę na ten czas.
   */
  endsNow?: boolean
}

export interface TemplatePlanProps {
  template: QuickTemplate
  type: TaskType | undefined
  choice: TemplateChoice
  options: TemplatePlanOptions
}

/**
 * Wpis z szablonu. Spotkanie z harmonogramu (`at`) dostaje godziny od–do; szablon
 * z czasem to wpis z czasem trwania; bez czasu startuje timer od `now`.
 */
export function templatePlan(props: TemplatePlanProps): TemplatePlan {
  const { template, type, choice, options } = props

  const base = {
    taskTypeId: template.taskTypeId,
    projectId: choice.projectId,
    title: template.title,
    link: choice.link,
    storyPoints: spForType({ type, value: template.storyPoints }),
    workDate: options.workDate,
    note: choice.note,
  }
  const finished = {
    overtimeMinutes: null,
    overtimeNote: null,
    estimateMinutes: null,
    extensionMinutes: null,
    extensionNote: null,
    running: false,
  }
  const duration = template.defaultDurationMinutes ?? choice.minutes
  const { at } = options
  if (at) {
    return {
      kind: TemplatePlanKind.Entry,
      input: {
        ...base,
        ...finished,
        startTime: at.start,
        endTime: at.end,
        durationMinutes:
          minutesBetween({ start: at.start, end: at.end }) ?? duration ?? 0,
      },
    }
  }

  const hasNoDuration = duration === null
  if (hasNoDuration) {
    return {
      kind: TemplatePlanKind.Timer,
      input: { ...base, startTime: options.now },
    }
  }

  const startsAt = toMinutes({ time: options.now }) - duration
  const fitsToday = startsAt >= 0
  const isJustFinished = options.endsNow === true && fitsToday
  if (isJustFinished) {
    return {
      kind: TemplatePlanKind.Entry,
      input: {
        ...base,
        ...finished,
        startTime: fromMinutes({ minutes: startsAt }),
        endTime: options.now,
        durationMinutes: duration,
      },
    }
  }

  return {
    kind: TemplatePlanKind.Entry,
    input: {
      ...base,
      ...finished,
      startTime: null,
      endTime: null,
      durationMinutes: duration,
    },
  }
}
