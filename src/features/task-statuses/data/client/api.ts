import { statusSchema } from '../dto'
import type { TaskStatus, TaskStatusInput } from '../dto'
import { z } from '#/lib/zod'
import { get, send, archive, withApply } from '#/shared/data/http'
import type { R } from '#/shared/data/http'
import { HttpMethod } from '#/lib/api-client'
import type { ApplyTo } from '#/shared/domain/apply'

export interface StatusesApi {
  list: () => R<Array<TaskStatus>>
  create: (input: TaskStatusInput, apply?: ApplyTo) => R<TaskStatus>
  update: (id: string, input: TaskStatusInput, apply?: ApplyTo) => R<TaskStatus>
  reorder: (ids: Array<string>) => R<Array<TaskStatus>>
  setDefault: (id: string, apply?: ApplyTo) => R<Array<TaskStatus>>
  setArchived: (id: string, archived: boolean, apply?: ApplyTo) => R<TaskStatus>
}

/** Wywołania API (/api/v1) tej funkcji; kształt odpowiedzi sprawdzają schematy z dto.ts. */
export const statusesApi: StatusesApi = {
  list: () => get({ path: '/task-statuses', schema: z.array(statusSchema) }),
  create: (input, apply) =>
    send({
      method: HttpMethod.POST,
      path: withApply({ path: '/task-statuses', apply }),
      schema: statusSchema,
      body: input,
    }),
  update: (id, input, apply) =>
    send({
      method: HttpMethod.PUT,
      path: withApply({ path: `/task-statuses/${id}`, apply }),
      schema: statusSchema,
      body: input,
    }),
  reorder: (ids) =>
    send({
      method: HttpMethod.PUT,
      path: '/task-statuses/order',
      schema: z.array(statusSchema),
      body: { ids },
    }),
  setDefault: (id, apply) =>
    send({
      method: HttpMethod.POST,
      path: withApply({ path: `/task-statuses/${id}/default`, apply }),
      schema: z.array(statusSchema),
    }),
  setArchived: (id, archived, apply) =>
    archive({
      resource: 'task-statuses',
      id,
      archived,
      schema: statusSchema,
      apply,
    }),
}
