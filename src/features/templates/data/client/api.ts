import { templateSchema } from '../dto'
import type { QuickTemplate, QuickTemplateInput } from '../dto'
import { emptyResponse, HttpMethod } from '#/lib/api-client'
import { z } from '#/lib/zod'
import { get, send } from '#/shared/data/http'
import type { R } from '#/shared/data/http'

export interface TemplatesApi {
  list: () => R<Array<QuickTemplate>>
  create: (input: QuickTemplateInput) => R<QuickTemplate>
  update: (id: string, input: QuickTemplateInput) => R<QuickTemplate>
  reorder: (ids: Array<string>) => R<Array<QuickTemplate>>
  remove: (id: string) => R<undefined>
}

/** Wywołania API (/api/v1) tej funkcji; kształt odpowiedzi sprawdzają schematy z dto.ts. */
export const templatesApi: TemplatesApi = {
  list: () =>
    get({ path: '/quick-templates', schema: z.array(templateSchema) }),
  create: (input) =>
    send({
      method: HttpMethod.POST,
      path: '/quick-templates',
      schema: templateSchema,
      body: input,
    }),
  update: (id, input) =>
    send({
      method: HttpMethod.PUT,
      path: `/quick-templates/${id}`,
      schema: templateSchema,
      body: input,
    }),
  reorder: (ids) =>
    send({
      method: HttpMethod.PUT,
      path: '/quick-templates/order',
      schema: z.array(templateSchema),
      body: { ids },
    }),
  remove: (id) =>
    send({
      method: HttpMethod.DELETE,
      path: `/quick-templates/${id}`,
      schema: emptyResponse,
    }),
}
