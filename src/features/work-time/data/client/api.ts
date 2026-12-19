import { emptyResponse, HttpMethod } from '#/lib/api-client'
import { z } from '#/lib/zod'
import { get, send } from '#/shared/data/http'
import type { R } from '#/shared/data/http'
import { workSessionSchema } from '../dto'
import type { WorkSession, WorkSessionInput } from '../dto'

/** Czas pracy (start i koniec pracy obok wpisów na zadania). */
export interface WorkSessionsApi {
  list: (date: string) => R<Array<WorkSession>>
  running: () => R<WorkSession | null>
  /** „Zacznij pracę”: od teraz. */
  start: () => R<WorkSession>
  /** „Zakończ pracę”: do teraz. */
  end: (id: string) => R<WorkSession>
  add: (input: WorkSessionInput) => R<WorkSession>
  update: (id: string, input: WorkSessionInput) => R<WorkSession>
  remove: (id: string) => R<undefined>
}

/** Wywołania API (/api/v1) tej funkcji; kształt odpowiedzi sprawdzają schematy z dto.ts. */
export const workSessionsApi: WorkSessionsApi = {
  list: (date) =>
    get({
      path: `/work-sessions?${new URLSearchParams({ date })}`,
      schema: z.array(workSessionSchema),
    }),
  running: () =>
    get({
      path: '/work-sessions/running',
      schema: workSessionSchema.nullable(),
    }),
  start: () =>
    send({
      method: HttpMethod.POST,
      path: '/work-sessions/start',
      schema: workSessionSchema,
    }),
  end: (id) =>
    send({
      method: HttpMethod.POST,
      path: `/work-sessions/${id}/end`,
      schema: workSessionSchema,
    }),
  add: (input) =>
    send({
      method: HttpMethod.POST,
      path: '/work-sessions',
      schema: workSessionSchema,
      body: input,
    }),
  update: (id, input) =>
    send({
      method: HttpMethod.PATCH,
      path: `/work-sessions/${id}`,
      schema: workSessionSchema,
      body: input,
    }),
  remove: (id) =>
    send({
      method: HttpMethod.DELETE,
      path: `/work-sessions/${id}`,
      schema: emptyResponse,
    }),
}
