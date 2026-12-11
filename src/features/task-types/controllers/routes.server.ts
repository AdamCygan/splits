import {
  MirrorKind,
  applyOf,
  mirrored,
} from '#/features/workspaces/data/server/sync.server'
import { scopeOf } from '#/server/http/scope'
import { Hono } from 'hono'
import type { AppEnv } from '#/server/http/context'
import { body } from '#/server/http/inputs'
import { taskTypeInput } from '../data/server/inputs.server'
import {
  cleanType,
  createTaskType,
  listTaskTypes,
  setTaskTypeArchived,
  updateTaskType,
} from '../data/server/repository.server'

export const taskTypeRoutes = new Hono<AppEnv>()
  .get('/', async (context) =>
    context.json(await listTaskTypes({ scope: scopeOf({ context }) })),
  )
  .post('/', async (context) => {
    const input = cleanType({
      input: await body({ context, schema: taskTypeInput }),
    })
    const scope = scopeOf({ context })
    const created = await mirrored({
      scope,
      apply: applyOf({ context }),
      kind: MirrorKind.WorkTypes,
      id: null,
      operation: () => createTaskType({ scope, input }),
      idOf: (taskType) => taskType.id,
    })

    return context.json(created, 201)
  })
  .put('/:id', async (context) => {
    const input = cleanType({
      input: await body({ context, schema: taskTypeInput }),
    })
    const scope = scopeOf({ context })
    const id = context.req.param('id')

    return context.json(
      await mirrored({
        scope,
        apply: applyOf({ context }),
        kind: MirrorKind.WorkTypes,
        id,
        operation: () => updateTaskType({ scope, id, input }),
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
        kind: MirrorKind.WorkTypes,
        id,
        operation: () => setTaskTypeArchived({ scope, id, archived }),
      }),
    )
  })
