import {
  MirrorKind,
  applyOf,
  mirrored,
  removedEverywhere,
} from '#/features/workspaces/data/server/sync.server'
import { scopeOf } from '#/server/http/scope'
import { Hono } from 'hono'
import type { AppEnv } from '#/server/http/context'
import { body } from '#/server/http/inputs'
import { tagInput } from '../data/server/inputs.server'
import {
  createTag,
  listTags,
  removeTag,
  updateTag,
} from '../data/server/repository.server'

export const tagRoutes = new Hono<AppEnv>()
  .get('/', async (context) =>
    context.json(await listTags({ scope: scopeOf({ context }) })),
  )
  .post('/', async (context) => {
    const input = await body({ context, schema: tagInput })
    const scope = scopeOf({ context })
    const created = await mirrored({
      scope,
      apply: applyOf({ context }),
      kind: MirrorKind.Tags,
      id: null,
      operation: () => createTag({ scope, input }),
      idOf: (tag) => tag.id,
    })

    return context.json(created, 201)
  })
  .put('/:id', async (context) => {
    const input = await body({ context, schema: tagInput })
    const scope = scopeOf({ context })
    const id = context.req.param('id')

    return context.json(
      await mirrored({
        scope,
        apply: applyOf({ context }),
        kind: MirrorKind.Tags,
        id,
        operation: () => updateTag({ scope, id, input }),
      }),
    )
  })
  .delete('/:id', async (context) => {
    await removedEverywhere({
      scope: scopeOf({ context }),
      apply: applyOf({ context }),
      kind: MirrorKind.Tags,
      id: context.req.param('id'),
      operation: (target, targetId) =>
        removeTag({ scope: target, id: targetId }),
    })

    return context.body(null, 204)
  })
