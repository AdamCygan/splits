import {
  applyOf,
  inTargets,
} from '#/features/workspaces/data/server/sync.server'
import { scopeOf } from '#/server/http/scope'
import { Hono } from 'hono'
import type { AppEnv } from '#/server/http/context'
import { ApiError } from '#/server/http/errors'
import { body } from '#/server/http/inputs'
import { validateScale } from '../domain/sp-scale'
import { scaleInput } from '../data/server/inputs.server'
import { getScale, replaceScale } from '../data/server/repository.server'
import { ErrorCode } from '#/shared/domain/error-code'
import { ErrorReason } from '#/shared/domain/error-reason'

export const scaleRoutes = new Hono<AppEnv>()
  .get('/', async (context) =>
    context.json(await getScale({ scope: scopeOf({ context }) })),
  )
  .put('/', async (context) => {
    const { steps } = await body({ context, schema: scaleInput })
    const hasScaleErrors = validateScale({ steps }).length > 0
    if (hasScaleErrors) {
      throw new ApiError(ErrorReason.ScaleInvalid, ErrorCode.Validation)
    }

    return context.json(
      await inTargets({
        scope: scopeOf({ context }),
        apply: applyOf({ context }),
        operation: (scope) => replaceScale({ scope, steps }),
      }),
    )
  })
