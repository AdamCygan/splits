import { LIMITS } from '#/features/task-types/domain/rules'
import { color, requirement, storyPoints, trimmed } from '#/server/http/inputs'
import { z } from 'zod'
import { TimeInputMode } from '#/features/settings/data/dto'

export const taskTypeInput = z.object({
  name: trimmed({ min: 1, max: LIMITS.taskTypeName }),
  color,
  titleLabel: trimmed({ min: 1, max: LIMITS.linkLabel }),
  defaultTitle: z.string().trim().max(LIMITS.templateTitle).default(''),
  linkRequirement: requirement,
  linkLabel: z.string().trim().max(LIMITS.linkLabel),
  descriptionRequirement: requirement,
  storyPointsRequirement: requirement,
  defaultStoryPoints: storyPoints.nullable(),
  defaultTimeInput: z.enum(TimeInputMode),
  countsAsFocusWork: z.boolean(),
})
