import { applyOf } from '#/features/workspaces/data/server/sync.server'
import { targetIds } from '#/features/workspaces/data/server/repository.server'
import { scopeOf } from '#/server/http/scope'
import { Hono } from 'hono'
import type { AppEnv } from '#/server/http/context'
import { body } from '#/server/http/inputs'
import { settingsInput } from '../data/server/inputs.server'
import { getSettings, updateSettings } from '../data/server/repository.server'

export const settingsRoutes = new Hono<AppEnv>()
  .get('/', async (context) =>
    context.json(await getSettings({ scope: scopeOf({ context }) })),
  )
  .put('/', async (context) => {
    const input = await body({ context, schema: settingsInput })
    const scope = scopeOf({ context })

    // Dzień pracy (cel, dni robocze…) może trafić do wszystkich przestrzeni naraz.
    return context.json(
      await updateSettings({
        scope,
        input,
        workspaceIds: await targetIds({ scope, applyTo: applyOf({ context }) }),
      }),
    )
  })
