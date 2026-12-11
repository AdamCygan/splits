export interface WorkKindColor {
  color: string
  ink: string
}

export interface SpScaleStep {
  points: number
  maxMinutes: number
}

/**
 * Kolory typów pracy — te same na landing page, w formularzu, w filmie i w analityce.
 * Kolor w interfejsie Timeblame oznacza zawsze rodzaj pracy, nigdy dekorację.
 * Nazwy typów są w słowniku (i18n/messages/common.ts → workTypes).
 */
/** Czy pole formularza wpisu jest ukryte, opcjonalne czy wymagane. */
export enum FieldRequirement {
  Hidden = 'hidden',
  Optional = 'optional',
  Required = 'required',
}

export enum WorkKind {
  Task = 'task',
  CodeReview = 'code_review',
  PairProgramming = 'pair_programming',
  AdditionalWork = 'additional_work',
  Meeting = 'meeting',
  Custom = 'custom',
}

export const workKindOrder: ReadonlyArray<WorkKind> = [
  WorkKind.Task,
  WorkKind.CodeReview,
  WorkKind.PairProgramming,
  WorkKind.AdditionalWork,
  WorkKind.Meeting,
  WorkKind.Custom,
]

/**
 * Domyślnie: zadania zawsze z SP, code review, pair programming i prace dodatkowe z SP opcjonalnymi,
 * spotkania bez SP. Użytkownik zmienia to w ustawieniach typu pracy.
 */
export const defaultSpRequirement: Record<WorkKind, FieldRequirement> = {
  [WorkKind.Task]: FieldRequirement.Required,
  [WorkKind.CodeReview]: FieldRequirement.Optional,
  [WorkKind.PairProgramming]: FieldRequirement.Optional,
  [WorkKind.AdditionalWork]: FieldRequirement.Optional,
  [WorkKind.Meeting]: FieldRequirement.Hidden,
  [WorkKind.Custom]: FieldRequirement.Optional,
}

export const workKindColors: Record<WorkKind, WorkKindColor> = {
  [WorkKind.Task]: { color: 'var(--wt-task)', ink: '#ffffff' },
  [WorkKind.CodeReview]: { color: 'var(--wt-review)', ink: 'var(--ink)' },
  [WorkKind.PairProgramming]: { color: 'var(--wt-pair)', ink: '#ffffff' },
  [WorkKind.AdditionalWork]: { color: 'var(--wt-extra)', ink: '#ffffff' },
  [WorkKind.Meeting]: { color: 'var(--wt-meeting)', ink: '#ffffff' },
  [WorkKind.Custom]: { color: 'var(--wt-custom)', ink: '#ffffff' },
}

/** Domyślna skala SP (konfigurowalna przez użytkownika). */
export const defaultSpScale: ReadonlyArray<SpScaleStep> = [
  { points: 0.5, maxMinutes: 30 },
  { points: 1, maxMinutes: 60 },
  { points: 2, maxMinutes: 120 },
  { points: 3, maxMinutes: 240 },
  { points: 5, maxMinutes: 480 },
  { points: 8, maxMinutes: 960 },
  { points: 13, maxMinutes: 1920 },
]
