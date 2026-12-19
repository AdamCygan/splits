import { Hono } from 'hono'
import type { AppEnv } from '#/server/http/context'
import { body, dateQuery, parse } from '#/server/http/inputs'
import { scopeOf } from '#/server/http/scope'
import {
  addWorkSession,
  endWorkSession,
  getRunningWorkSession,
  listWorkSessions,
  removeWorkSession,
  startWorkSession,
  updateWorkSession,
} from '../data/server/repository.server'
import { workSessionInput } from '../data/server/inputs.server'

/** Czas pracy (opcjonalny): start i koniec pracy obok wpisów na zadania. */
export const workSessionRoutes = new Hono<AppEnv>()
  /** Czas pracy z dnia (?date=), od najwcześniejszego startu. */
  .get('/', async (context) => {
    const { date } = parse({ schema: dateQuery, raw: context.req.query() })

    return context.json(
      await listWorkSessions({ scope: scopeOf({ context }), date }),
    )
  })

  /** Trwający czas pracy albo null. */
  .get('/running', async (context) => {
    return context.json(
      await getRunningWorkSession({ scope: scopeOf({ context }) }),
    )
  })

  /** „Zacznij pracę”: od teraz. */
  .post('/start', async (context) => {
    return context.json(
      await startWorkSession({ scope: scopeOf({ context }) }),
      201,
    )
  })

  /** „Zakończ pracę”: do teraz. */
  .post('/:id/end', async (context) => {
    const scope = scopeOf({ context })

    return context.json(
      await endWorkSession({ scope, id: context.req.param('id') }),
    )
  })

  /** Czas pracy dopisany po fakcie (godziny od–do). */
  .post('/', async (context) => {
    const scope = scopeOf({ context })
    const input = await body({ context, schema: workSessionInput })

    return context.json(await addWorkSession({ scope, input }), 201)
  })

  /** Poprawka godzin zakończonego czasu pracy. */
  .patch('/:id', async (context) => {
    const scope = scopeOf({ context })
    const input = await body({ context, schema: workSessionInput })

    return context.json(
      await updateWorkSession({ scope, id: context.req.param('id'), input }),
    )
  })

  .delete('/:id', async (context) => {
    const scope = scopeOf({ context })

    await removeWorkSession({ scope, id: context.req.param('id') })

    return context.body(null, 204)
  })
