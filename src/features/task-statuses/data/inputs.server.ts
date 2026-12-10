import { LIMITS } from '#/features/task-types/domain/rules'
import { color, trimmed } from '#/server/http/inputs'
import { z } from 'zod'
import { StatusCategory } from '#/features/task-statuses/data/dto'

export const statusInput = z.object({
  name: trimmed({ min: 1, max: LIMITS.statusName }),
  category: z.enum(StatusCategory),
  color,
})
