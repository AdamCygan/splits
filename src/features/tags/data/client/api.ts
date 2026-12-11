import { tagSchema } from '../dto'
import type { Tag, TagInput } from '../dto'
import { emptyResponse, HttpMethod } from '#/lib/api-client'
import { z } from '#/lib/zod'
import { get, send, withApply } from '#/shared/data/http'
import type { R } from '#/shared/data/http'
import type { ApplyTo } from '#/shared/domain/apply'

export interface TagsApi {
  list: () => R<Array<Tag>>
  create: (input: TagInput, apply?: ApplyTo) => R<Tag>
  update: (id: string, input: TagInput, apply?: ApplyTo) => R<Tag>
  remove: (id: string, apply?: ApplyTo) => R<undefined>
}

/** Wywołania API (/api/v1) tej funkcji; kształt odpowiedzi sprawdzają schematy z dto.ts. */
export const tagsApi: TagsApi = {
  list: () => get({ path: '/tags', schema: z.array(tagSchema) }),
  create: (input, apply) =>
    send({
      method: HttpMethod.POST,
      path: withApply({ path: '/tags', apply }),
      schema: tagSchema,
      body: input,
    }),
  update: (id, input, apply) =>
    send({
      method: HttpMethod.PUT,
      path: withApply({ path: `/tags/${id}`, apply }),
      schema: tagSchema,
      body: input,
    }),
  remove: (id, apply) =>
    send({
      method: HttpMethod.DELETE,
      path: withApply({ path: `/tags/${id}`, apply }),
      schema: emptyResponse,
    }),
}
