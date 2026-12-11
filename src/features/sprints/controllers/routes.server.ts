import {
  MirrorKind,
  applyOf,
  inTargets,
  mirrored,
  removedEverywhere,
} from '#/features/workspaces/data/server/sync.server'
import { scopeOf } from '#/server/http/scope'
import { Hono } from 'hono'
import type { AppEnv } from '#/server/http/context'
import { body } from '#/server/http/inputs'
import { cadenceInput, sprintInput } from '../data/server/inputs.server'
import {
  createSprint,
  getCadenceFor,
  getSprints,
  removeCadence,
  removeSprint,
  saveCadence,
  updateSprint,
} from '../data/server/repository.server'

export const sprintRoutes = new Hono<AppEnv>()
  .get('/cadence', async (context) =>
    context.json(await getCadenceFor({ scope: scopeOf({ context }) })),
  )
  .put('/cadence', async (context) => {
    const input = await body({ context, schema: cadenceInput })

    return context.json(
      await inTargets({
        scope: scopeOf({ context }),
        apply: applyOf({ context }),
        operation: (scope) => saveCadence({ scope, input }),
      }),
    )
  })
  .delete('/cadence', async (context) => {
    await inTargets({
      scope: scopeOf({ context }),
      apply: applyOf({ context }),
      operation: (target) => removeCadence({ scope: target }),
    })

    return context.json(null)
  })
  .get('/', async (context) =>
    context.json(await getSprints({ scope: scopeOf({ context }) })),
  )
  .post('/', async (context) => {
    const input = await body({ context, schema: sprintInput })
    const scope = scopeOf({ context })
    const created = await mirrored({
      scope,
      apply: applyOf({ context }),
      kind: MirrorKind.Sprints,
      id: null,
      operation: () => createSprint({ scope, input }),
      idOf: (sprint) => sprint.id,
    })

    return context.json(created, 201)
  })
  .put('/:id', async (context) => {
    const input = await body({ context, schema: sprintInput })
    const scope = scopeOf({ context })
    const id = context.req.param('id')

    return context.json(
      await mirrored({
        scope,
        apply: applyOf({ context }),
        kind: MirrorKind.Sprints,
        id,
        operation: () => updateSprint({ scope, id, input }),
      }),
    )
  })
  .delete('/:id', async (context) => {
    await removedEverywhere({
      scope: scopeOf({ context }),
      apply: applyOf({ context }),
      kind: MirrorKind.Sprints,
      id: context.req.param('id'),
      operation: (target, targetId) =>
        removeSprint({ scope: target, id: targetId }),
    })

    return context.body(null, 204)
  })
