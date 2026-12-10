import { workBreakSchema } from './dto'
import type { WorkBreak, WorkBreakInput } from './dto'
import { timeEntrySchema } from '#/features/time-entries/data/dto'
import type { TimeEntry } from '#/features/time-entries/data/dto'
import { emptyResponse, HttpMethod } from '#/lib/api-client'
import { z } from '#/lib/zod'
import { get, send } from '#/shared/data/http'
import type { R } from '#/shared/data/http'

/** Przerwy w pracy (nie są czasem pracy). */
export interface BreaksApi {
  list: (date: string) => R<Array<WorkBreak>>
  running: () => R<WorkBreak | null>
  /** Start przerwy; działający timer zadania zostaje wstrzymany. */
  start: () => R<{ break: WorkBreak; paused: TimeEntry | null }>
  /** Koniec przerwy; `resume` wznawia zadanie wstrzymane na jej czas. */
  end: (
    id: string,
    resume: boolean,
  ) => R<{ break: WorkBreak; resumed: TimeEntry | null }>
  add: (input: WorkBreakInput) => R<WorkBreak>
  /** Poprawka zapisanej (zakończonej) przerwy. */
  update: (id: string, input: WorkBreakInput) => R<WorkBreak>
  remove: (id: string) => R<undefined>
}

/** Wywołania API (/api/v1) tej funkcji; kształt odpowiedzi sprawdzają schematy z dto.ts. */
export const breaksApi: BreaksApi = {
  list: (date) =>
    get({
      path: `/breaks?${new URLSearchParams({ date })}`,
      schema: z.array(workBreakSchema),
    }),
  running: () =>
    get({ path: '/breaks/running', schema: workBreakSchema.nullable() }),
  start: () =>
    send({
      method: HttpMethod.POST,
      path: '/breaks/start',
      schema: z.object({
        break: workBreakSchema,
        paused: timeEntrySchema.nullable(),
      }),
    }),
  end: (id, resume) =>
    send({
      method: HttpMethod.POST,
      path: `/breaks/${id}/end`,
      schema: z.object({
        break: workBreakSchema,
        resumed: timeEntrySchema.nullable(),
      }),
      body: { resume },
    }),
  add: (input) =>
    send({
      method: HttpMethod.POST,
      path: '/breaks',
      schema: workBreakSchema,
      body: input,
    }),
  update: (id, input) =>
    send({
      method: HttpMethod.PATCH,
      path: `/breaks/${id}`,
      schema: workBreakSchema,
      body: input,
    }),
  remove: (id) =>
    send({
      method: HttpMethod.DELETE,
      path: `/breaks/${id}`,
      schema: emptyResponse,
    }),
}
