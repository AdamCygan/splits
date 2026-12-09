import { Hono } from 'hono'
import type { AppEnv } from '#/server/http/context'
import type { Context } from 'hono'
import { readBytes } from '#/server/http/body-limit'
import { body, parse } from '#/server/http/inputs'
import { rateLimit } from '#/server/http/rate-limit'
import {
  adminFeedbackChangeInput,
  adminFeedbackFilterInput,
  feedbackInput,
} from '../data/inputs.server'
import {
  createFeedback,
  listFeedback,
  listMyFeedback,
  updateFeedback,
} from '../data/repository.server'
import { addScreenshot, readScreenshot } from '../data/screenshots.server'

/**
 * Obraz zrzutu: typ ustalony przy zapisie z bajtów. Nagłówki API (CSP z sandboxem, nosniff)
 * pilnują, żeby nawet otwarty bezpośrednio w karcie nie mógł niczego uruchomić.
 */
interface StoredScreenshot {
  contentType: string
  data: Buffer
}

function sendScreenshot(
  context: Context<AppEnv>,
  screenshot: StoredScreenshot,
) {
  return context.body(new Uint8Array(screenshot.data), 200, {
    'Content-Type': screenshot.contentType,
    'Content-Disposition': 'inline; filename="screenshot"',
    'Cache-Control': 'private, max-age=3600',
  })
}

/** Zgłoszenia użytkownika (/api/v1/feedback). */
export const feedbackRoutes = new Hono<AppEnv>()
  .get('/', async (context) =>
    context.json(await listMyFeedback(context.get('userId'))),
  )
  .post('/', async (context) => {
    const userId = context.get('userId')

    rateLimit(`feedback:${userId}`, 10, 60 * 60_000)
    const input = await body(context, feedbackInput)

    return context.json(await createFeedback(userId, input), 201)
  })
  /** Zrzut ekranu do własnego zgłoszenia: surowe bajty PNG albo JPEG w ciele żądania. */
  .post('/:id/screenshots', async (context) => {
    const userId = context.get('userId')
    const bytes = await readBytes(context.req.raw)
    const screenshot = await addScreenshot(
      userId,
      context.req.param('id'),
      bytes,
    )

    return context.json(screenshot, 201)
  })
  .get('/:id/screenshots/:screenshotId', async (context) =>
    sendScreenshot(
      context,
      await readScreenshot(
        context.req.param('id'),
        context.req.param('screenshotId'),
        context.get('userId'),
      ),
    ),
  )

/** Skrzynka zgłoszeń w panelu admina (/api/v1/admin/feedback; dostęp pilnuje requireAdmin). */
export const adminFeedbackRoutes = new Hono<AppEnv>()
  .get('/feedback', async (context) => {
    const filter = parse(adminFeedbackFilterInput, context.req.query())

    return context.json(await listFeedback(filter))
  })
  .get('/feedback/:id/screenshots/:screenshotId', async (context) =>
    sendScreenshot(
      context,
      await readScreenshot(
        context.req.param('id'),
        context.req.param('screenshotId'),
        null,
      ),
    ),
  )
  .patch('/feedback/:id', async (context) => {
    const change = await body(context, adminFeedbackChangeInput)

    return context.json(
      await updateFeedback(
        context.get('admin')!,
        context.req.param('id'),
        change,
      ),
    )
  })
