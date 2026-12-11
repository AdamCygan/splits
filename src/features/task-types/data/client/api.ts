import { taskTypeSchema } from '../dto'
import type { TaskType, TaskTypeInput } from '../dto'
import { z } from '#/lib/zod'
import { get, send, archive, withApply } from '#/shared/data/http'
import type { R } from '#/shared/data/http'
import { HttpMethod } from '#/lib/api-client'
import type { ApplyTo } from '#/shared/domain/apply'

export interface TaskTypesApi {
  list: () => R<Array<TaskType>>
  create: (input: TaskTypeInput, apply?: ApplyTo) => R<TaskType>
  update: (id: string, input: TaskTypeInput, apply?: ApplyTo) => R<TaskType>
  setArchived: (id: string, archived: boolean, apply?: ApplyTo) => R<TaskType>
}

/** Wywołania API (/api/v1) tej funkcji; kształt odpowiedzi sprawdzają schematy z dto.ts. */
export const taskTypesApi: TaskTypesApi = {
  list: () => get({ path: '/task-types', schema: z.array(taskTypeSchema) }),
  create: (input, apply) =>
    send({
      method: HttpMethod.POST,
      path: withApply({ path: '/task-types', apply }),
      schema: taskTypeSchema,
      body: input,
    }),
  update: (id, input, apply) =>
    send({
      method: HttpMethod.PUT,
      path: withApply({ path: `/task-types/${id}`, apply }),
      schema: taskTypeSchema,
      body: input,
    }),
  setArchived: (id, archived, apply) =>
    archive({
      resource: 'task-types',
      id,
      archived,
      schema: taskTypeSchema,
      apply,
    }),
}
