import { TimeInputMode } from '#/features/settings/data/dto'
import { z } from '#/lib/zod'
import { idSchema } from '#/shared/data/dto'
import {
  FieldRequirement,
  WorkKind,
} from '#/features/task-types/domain/work-types'

/** Kontrakt API (task-types): typy DTO i schematy Zod sprawdzające odpowiedzi serwera. */

export interface TaskType {
  id: string
  kind: WorkKind
  name: string
  color: string
  isSystem: boolean
  titleLabel: string
  /** Tytuł wpisany w formularz po wybraniu typu, np. „Code review”; '' = pole puste. */
  defaultTitle: string
  linkRequirement: FieldRequirement
  linkLabel: string
  descriptionRequirement: FieldRequirement
  /** Czy wpis tego typu ma story pointy: wymagane (zadania), opcjonalne (CR, pair) albo wcale (spotkania). */
  storyPointsRequirement: FieldRequirement
  /** Wartość zaznaczona w formularzu; null = domyślnie bez SP (tylko gdy SP nie są wymagane). */
  defaultStoryPoints: number | null
  defaultTimeInput: TimeInputMode
  countsAsFocusWork: boolean
  sortOrder: number
  archivedAt: string | null
}

// ---------- Dane wejściowe (create/update) ----------

export type TaskTypeInput = Omit<
  TaskType,
  'id' | 'kind' | 'isSystem' | 'sortOrder' | 'archivedAt'
>

const requirementSchema = z.enum(FieldRequirement)

const workKindSchema = z.enum(WorkKind)

export const taskTypeSchema = z.object({
  id: idSchema,
  kind: workKindSchema,
  name: z.string(),
  color: z.string(),
  isSystem: z.boolean(),
  titleLabel: z.string(),
  defaultTitle: z.string(),
  linkRequirement: requirementSchema,
  linkLabel: z.string(),
  descriptionRequirement: requirementSchema,
  storyPointsRequirement: requirementSchema,
  defaultStoryPoints: z.number().nullable(),
  defaultTimeInput: z.enum(TimeInputMode),
  countsAsFocusWork: z.boolean(),
  sortOrder: z.number().int(),
  archivedAt: z.string().nullable(),
})
