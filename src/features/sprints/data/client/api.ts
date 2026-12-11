import { cadenceSchema, sprintSchema } from '../dto'
import type { Sprint, SprintCadence, SprintInput } from '../dto'
import { emptyResponse, HttpMethod } from '#/lib/api-client'
import { z } from '#/lib/zod'
import { get, send, withApply } from '#/shared/data/http'
import type { R } from '#/shared/data/http'
import type { ApplyTo } from '#/shared/domain/apply'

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
  setCadence: (input, apply) => {
    const request = input
      ? send({
          method: HttpMethod.PUT,
          path: withApply({ path: '/sprints/cadence', apply }),
          schema: cadenceSchema,
          body: input,
        })
      : send({
          method: HttpMethod.DELETE,
          path: withApply({ path: '/sprints/cadence', apply }),
          schema: cadenceSchema,
        })

    return request
  },
  list: () => get({ path: '/sprints', schema: z.array(sprintSchema) }),
  create: (input, apply) =>
    send({
      method: HttpMethod.POST,
      path: withApply({ path: '/sprints', apply }),
      schema: sprintSchema,
      body: input,
    }),
  update: (id, input, apply) =>
    send({
      method: HttpMethod.PUT,
      path: withApply({ path: `/sprints/${id}`, apply }),
      schema: sprintSchema,
      body: input,
    }),
  remove: (id, apply) =>
    send({
      method: HttpMethod.DELETE,
      path: withApply({ path: `/sprints/${id}`, apply }),
      schema: emptyResponse,
    }),
}
