import { projectSchema } from '../dto'
import type { Project, ProjectInput } from '../dto'
import { z } from '#/lib/zod'
import { get, send, archive } from '#/shared/data/http'
import type { R } from '#/shared/data/http'
import { HttpMethod } from '#/lib/api-client'

export interface ProjectsApi {
  list: () => R<Array<Project>>
  create: (input: ProjectInput) => R<Project>
  update: (id: string, input: ProjectInput) => R<Project>
  setArchived: (id: string, archived: boolean) => R<Project>
}

/** Wywołania API (/api/v1) tej funkcji; kształt odpowiedzi sprawdzają schematy z dto.ts. */
export const projectsApi: ProjectsApi = {
  list: () => get({ path: '/projects', schema: z.array(projectSchema) }),
  create: (input) =>
    send({
      method: HttpMethod.POST,
      path: '/projects',
      schema: projectSchema,
      body: input,
    }),
  update: (id, input) =>
    send({
      method: HttpMethod.PUT,
      path: `/projects/${id}`,
      schema: projectSchema,
      body: input,
    }),
  setArchived: (id, archived) =>
    archive({ resource: 'projects', id, archived, schema: projectSchema }),
}
