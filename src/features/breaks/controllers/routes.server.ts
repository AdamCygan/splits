import { scopeOf } from '#/server/http/scope'
import {
  listBreaks,
  getRunningBreak,
  startBreak,
  endBreak,
  addBreak,
  removeBreak,
  updateBreak,
} from '../data/server/repository.server'
import { Hono } from 'hono'
import type { AppEnv } from '#/server/http/context'
import { body, dateQuery, parse } from '#/server/http/inputs'
import { breakEndInput, breakInput } from '../data/server/inputs.server'

export const breakRoutes = new Hono<AppEnv>()
  /** Przerwy z dnia (?date=), od najwcześniejszej. */
  .get('/', async (context) => {
    const { date } = parse({ schema: dateQuery, raw: context.req.query() })

    return context.json(await listBreaks({ scope: scopeOf({ context }), date }))
  })

  /** Trwająca przerwa albo null. */
  .get('/running', async (context) => {
    return context.json(await getRunningBreak({ scope: scopeOf({ context }) }))
  })

  /**
   * Start przerwy: działający timer zadania zostaje wstrzymany (jak „Wstrzymaj”), a przerwa
   * zapamiętuje je, żeby „Koniec przerwy” mogło je od razu wznowić.
   */
  .post('/start', async (context) => {
    const scope = scopeOf({ context })

    return context.json(await startBreak({ scope }), 201)
  })

  /** Koniec przerwy: czas liczony od startu (co najmniej minuta); opcjonalnie wznawia zadanie. */
  .post('/:id/end', async (context) => {
    const scope = scopeOf({ context })
    const { resume } = await body({ context, schema: breakEndInput })

    return context.json(
      await endBreak({ scope, id: context.req.param('id'), resume }),
    )
  })

  /** Przerwa dopisana po fakcie (czas trwania albo godziny od–do). */
  .post('/', async (context) => {
    const scope = scopeOf({ context })
    const input = await body({ context, schema: breakInput })

    return context.json(await addBreak({ scope, input }), 201)
  })

  /** Poprawka zapisanej przerwy: te same pola co przy dopisaniu. */
  .patch('/:id', async (context) => {
    const scope = scopeOf({ context })
    const input = await body({ context, schema: breakInput })

    return context.json(
      await updateBreak({ scope, id: context.req.param('id'), input }),
    )
  })

  .delete('/:id', async (context) => {
    const scope = scopeOf({ context })

    await removeBreak({ scope, id: context.req.param('id') })

    return context.body(null, 204)
  })
