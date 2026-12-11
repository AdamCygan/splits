import {
  MirrorKind,
  applyOf,
  mirrored,
} from '#/features/workspaces/data/server/sync.server'
import { scopeOf } from '#/server/http/scope'
import { Hono } from 'hono'
import type { AppEnv } from '#/server/http/context'
import { body, idsInput } from '#/server/http/inputs'
import { statusInput } from '../data/server/inputs.server'
import {
  createStatus,
  getStatuses,
  reorderStatuses,
  setDefaultStatus,
  setStatusArchived,
  updateStatus,
} from '../data/server/repository.server'

export const statusRoutes = new Hono<AppEnv>()
  .get('/', async (context) =>
    context.json(await getStatuses({ scope: scopeOf({ context }) })),
  )
  .post('/', async (context) => {
    const input = await body({ context, schema: statusInput })
    const scope = scopeOf({ context })
    const created = await mirrored({
      scope,
      apply: applyOf({ context }),
      kind: MirrorKind.Statuses,
      id: null,
      operation: () => createStatus({ scope, input }),
      idOf: (taskStatus) => taskStatus.id,
    })

    return context.json(created, 201)
  })
  .put('/order', async (context) => {
    const { ids } = await body({ context, schema: idsInput })

    return context.json(
      await reorderStatuses({ scope: scopeOf({ context }), ids }),
    )
  })
  .put('/:id', async (context) => {
    const input = await body({ context, schema: statusInput })
    const scope = scopeOf({ context })
    const id = context.req.param('id')

    return context.json(
      await mirrored({
        scope,
        apply: applyOf({ context }),
        kind: MirrorKind.Statuses,
        id,
        operation: () => updateStatus({ scope, id, input }),
      }),
    )
  })
  .post('/:id/default', async (context) => {
    const scope = scopeOf({ context })
    const id = context.req.param('id')

    return context.json(
      await mirrored({
        scope,
        apply: applyOf({ context }),
        kind: MirrorKind.Statuses,
        id,
        operation: () => setDefaultStatus({ scope, id }),
      }),
    )
  })
  .post('/:id/:action{archive|restore}', async (context) => {
    const archived = context.req.param('action') === 'archive'
    const scope = scopeOf({ context })
    const id = context.req.param('id')

    return context.json(
      await mirrored({
        scope,
        apply: applyOf({ context }),
        kind: MirrorKind.Statuses,
        id,
        operation: () => setStatusArchived({ scope, id, archived }),
      }),
    )
  })
