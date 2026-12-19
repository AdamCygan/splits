import { day, time } from '#/server/http/inputs'
import { z } from 'zod'
import { WorkSessionKind } from '#/features/work-time/data/dto'

/** Czas pracy dopisany albo poprawiony ręcznie: godziny od–do w jednym dniu. */
export const workSessionInput = z.object({
  kind: z.enum(WorkSessionKind).default(WorkSessionKind.Regular),
  workDate: day,
  startTime: time,
  endTime: time,
})
