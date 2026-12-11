import {
  applyOf,
  inTargets,
} from '#/features/workspaces/data/server/sync.server'
import { scopeOf } from '#/server/http/scope'
import { Hono } from 'hono'
import type { AppEnv } from '#/server/http/context'
import { invalid } from '#/server/http/errors'
import { body, parse, rangeQuery } from '#/server/http/inputs'
import { diffDays } from '#/shared/domain/dates'
import { dayOffInput } from '../data/server/inputs.server'
import {
  listDaysOff,
  removeDaysOff,
  setDaysOff,
} from '../data/server/repository.server'

/** Najdłuższy zakres w jednym zapisie (rok urlopu z zapasem). */
const MAX_RANGE_DAYS = 366

export const dayOffRoutes = new Hono<AppEnv>()
  .get('/', async (context) => {
    const { from, to } = parse({ schema: rangeQuery, raw: context.req.query() })

    return context.json(
      await listDaysOff({ scope: scopeOf({ context }), from, to }),
    )
  })

  /**
   * Zaznacza zakres jako wolne. Weekendy i inne dni spoza dni pracy z ustawień są pomijane,
   * chyba że zakres to jeden dzień (np. dyżur w sobotę, który odbierasz). Zwraca zapisane dni.
   */
  .put('/', async (context) => {
    const input = await body({ context, schema: dayOffInput })
    const isReversedRange = input.to < input.from
    if (isReversedRange) {
      throw invalid({ field: 'to' })
    }

    const length = diffDays({ from: input.from, to: input.to }) + 1
    const isTooLong = length > MAX_RANGE_DAYS
    if (isTooLong) {
      throw invalid({ field: 'to' })
    }

    return context.json(
      await inTargets({
        scope: scopeOf({ context }),
        apply: applyOf({ context }),
        operation: (scope) => setDaysOff({ scope, input, length }),
      }),
    )
  })

  /** Usuwa dni wolne z zakresu (?from=&to=), np. cały urlop albo jeden dzień. */
  .delete('/', async (context) => {
    const { from, to } = parse({ schema: rangeQuery, raw: context.req.query() })
    const isReversedRange = to < from
    if (isReversedRange) {
      throw invalid({ field: 'to' })
    }

    await inTargets({
      scope: scopeOf({ context }),
      apply: applyOf({ context }),
      operation: (scope) => removeDaysOff({ scope, from, to }),
    })

    return context.body(null, 204)
  })
