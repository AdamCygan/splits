import { cadenceSchema, sprintSchema } from './dto'
import type { Sprint, SprintCadence, SprintInput } from './dto'
import { emptyResponse } from '#/lib/api-client'
import { z } from '#/lib/zod'
import { get, send, withApply } from '#/shared/data/http'
import type { ApplyTo, R } from '#/shared/data/http'

export interface SprintsApi {
  getCadence: () => R<SprintCadence | null>
  setCadence: (
    input: SprintCadence | null,
    apply?: ApplyTo,
  ) => R<SprintCadence | null>
  list: () => R<Array<Sprint>>
  create: (input: SprintInput, apply?: ApplyTo) => R<Sprint>
  update: (id: string, input: SprintInput, apply?: ApplyTo) => R<Sprint>
  remove: (id: string, apply?: ApplyTo) => R<undefined>
}

/** Wywołania API (/api/v1) tej funkcji; kształt odpowiedzi sprawdzają schematy z dto.ts. */
export const sprintsApi: SprintsApi = {
  getCadence: () => get({ path: '/sprints/cadence', schema: cadenceSchema }),
  setCadence: (input, apply) =>
    input
      ? send({
          method: 'PUT',
          path: withApply({ path: '/sprints/cadence', apply }),
          schema: cadenceSchema,
          body: input,
        })
      : send({
          method: 'DELETE',
          path: withApply({ path: '/sprints/cadence', apply }),
          schema: cadenceSchema,
        }),
  list: () => get({ path: '/sprints', schema: z.array(sprintSchema) }),
  create: (input, apply) =>
    send({
      method: 'POST',
      path: withApply({ path: '/sprints', apply }),
      schema: sprintSchema,
      body: input,
    }),
  update: (id, input, apply) =>
    send({
      method: 'PUT',
      path: withApply({ path: `/sprints/${id}`, apply }),
      schema: sprintSchema,
      body: input,
    }),
  remove: (id, apply) =>
    send({
      method: 'DELETE',
      path: withApply({ path: `/sprints/${id}`, apply }),
      schema: emptyResponse,
    }),
}
