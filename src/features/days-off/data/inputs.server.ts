import { day } from '#/server/http/inputs'
import { z } from 'zod'
import { DayOffKind } from '#/features/days-off/data/dto'

export const dayOffInput = z.object({
  from: day,
  to: day,
  kind: z.enum(DayOffKind),
  note: z.string().max(200).nullable().default(null),
})
