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
} from '../data/server/inputs.server'
import {
  createFeedback,
  listFeedback,
  listMyFeedback,
  updateFeedback,
} from '../data/server/repository.server'
import {
  addScreenshot,
  readScreenshot,
} from '../data/server/screenshots.server'

/**
 * Obraz zrzutu: typ ustalony przy zapisie z bajtów. Nagłówki API (CSP z sandboxem, nosniff)
 * pilnują, żeby nawet otwarty bezpośrednio w karcie nie mógł niczego uruchomić.
 */
interface StoredScreenshot {
  contentType: string
  data: Buffer
}

interface SendScreenshotProps {
  context: Context<AppEnv>
  screenshot: StoredScreenshot
}

function sendScreenshot(props: SendScreenshotProps) {
  const { context, screenshot } = props

  return context.body(new Uint8Array(screenshot.data), 200, {
    'Content-Type': screenshot.contentType,
    'Content-Disposition': 'inline; filename="screenshot"',
    'Cache-Control': 'private, max-age=3600',
  })
}

/** Zgłoszenia użytkownika (/api/v1/feedback). */
export const feedbackRoutes = new Hono<AppEnv>()
  .get('/', async (context) =>
    context.json(await listMyFeedback({ userId: context.get('userId') })),
  )
  .post('/', async (context) => {
    const userId = context.get('userId')

    rateLimit({ key: `feedback:${userId}`, max: 10, windowMs: 60 * 60_000 })
    const input = await body({ context, schema: feedbackInput })

    return context.json(await createFeedback({ userId, input }), 201)
  })
  /** Zrzut ekranu do własnego zgłoszenia: surowe bajty PNG albo JPEG w ciele żądania. */
  .post('/:id/screenshots', async (context) => {
    const userId = context.get('userId')
    const bytes = await readBytes({ request: context.req.raw })
    const screenshot = await addScreenshot({
      userId,
      feedbackId: context.req.param('id'),
      bytes,
    })

    return context.json(screenshot, 201)
  })
  .get('/:id/screenshots/:screenshotId', async (context) =>
    sendScreenshot({
      context,
      screenshot: await readScreenshot({
        feedbackId: context.req.param('id'),
        screenshotId: context.req.param('screenshotId'),
        authorId: context.get('userId'),
      }),
    }),
  )

/** Skrzynka zgłoszeń w panelu admina (/api/v1/admin/feedback; dostęp pilnuje requireAdmin). */
export const adminFeedbackRoutes = new Hono<AppEnv>()
  .get('/feedback', async (context) => {
    const filter = parse({
      schema: adminFeedbackFilterInput,
      raw: context.req.query(),
    })

    return context.json(await listFeedback({ filter }))
  })
  .get('/feedback/:id/screenshots/:screenshotId', async (context) =>
    sendScreenshot({
      context,
      screenshot: await readScreenshot({
        feedbackId: context.req.param('id'),
        screenshotId: context.req.param('screenshotId'),
        authorId: null,
      }),
    }),
  )
  .patch('/feedback/:id', async (context) => {
    const change = await body({ context, schema: adminFeedbackChangeInput })

    return context.json(
      await updateFeedback({
        admin: context.get('admin')!,
        id: context.req.param('id'),
        change,
      }),
    )
  })
