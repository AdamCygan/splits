import { workspaceSchema, workspaceStateSchema } from '../dto'
import type {
  Workspace,
  WorkspaceCopyInput,
  WorkspaceCreateInput,
  WorkspaceInput,
  WorkspacePrefs,
  WorkspaceState,
} from '../dto'
import { emptyResponse, HttpMethod } from '#/lib/api-client'
import { z } from '#/lib/zod'
import { get, send } from '#/shared/data/http'
import type { R } from '#/shared/data/http'

export interface WorkspacesApi {
  state: () => R<WorkspaceState>
  create: (input: WorkspaceCreateInput) => R<Workspace>
  update: (id: string, input: WorkspaceInput) => R<Workspace>
  remove: (id: string) => R<undefined>
  reorder: (ids: Array<string>) => R<Array<Workspace>>
  /** Bieżąca przestrzeń tej przeglądarki (ciasteczko ustawia serwer). */
  setCurrent: (id: string) => R<WorkspaceState>
  copy: (id: string, input: WorkspaceCopyInput) => R<undefined>
  prefs: (input: Partial<WorkspacePrefs>) => R<WorkspaceState>
}

/** Wywołania API (/api/v1) tej funkcji; kształt odpowiedzi sprawdzają schematy z dto.ts. */
export const workspacesApi: WorkspacesApi = {
  state: () => get({ path: '/workspaces', schema: workspaceStateSchema }),
  create: (input) =>
    send({
      method: HttpMethod.POST,
      path: '/workspaces',
      schema: workspaceSchema,
      body: input,
    }),
  update: (id, input) =>
    send({
      method: HttpMethod.PUT,
      path: `/workspaces/${id}`,
      schema: workspaceSchema,
      body: input,
    }),
  remove: (id) =>
    send({
      method: HttpMethod.DELETE,
      path: `/workspaces/${id}`,
      schema: emptyResponse,
    }),
  reorder: (ids) =>
    send({
      method: HttpMethod.PUT,
      path: '/workspaces/order',
      schema: z.array(workspaceSchema),
      body: { ids },
    }),
  setCurrent: (id) =>
    send({
      method: HttpMethod.PUT,
      path: '/workspaces/current',
      schema: workspaceStateSchema,
      body: { id },
    }),
  copy: (id, input) =>
    send({
      method: HttpMethod.POST,
      path: `/workspaces/${id}/copy`,
      schema: emptyResponse,
      body: input,
    }),
  prefs: (input) =>
    send({
      method: HttpMethod.PUT,
      path: '/workspaces/prefs',
      schema: workspaceStateSchema,
      body: input,
    }),
}
