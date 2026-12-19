import { day, time } from '#/server/http/inputs'
import { z } from 'zod'

/** Czas pracy dopisany albo poprawiony ręcznie: godziny od–do w jednym dniu. */
export const workSessionInput = z.object({
  workDate: day,
  startTime: time,
  endTime: time,
})
