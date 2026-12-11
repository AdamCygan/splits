import { and, asc, count, eq, inArray } from 'drizzle-orm'
import { database } from '#/server/db/client'
import { feedback, feedbackAttachments } from '#/server/db/schema'
import { ApiError, notFound } from '#/server/http/errors'
import { ErrorCode } from '#/shared/domain/error-code'
import {
  SCREENSHOT_LIMITS,
  screenshotProblem,
  stripScreenshotMetadata,
  ScreenshotProblem,
} from '../../domain/screenshot'
import type { FeedbackScreenshot } from '../dto'
import { ErrorReason } from '#/shared/domain/error-reason'

const problemReason = {
  [ScreenshotProblem.Type]: ErrorReason.FeedbackScreenshotType,
  [ScreenshotProblem.Size]: ErrorReason.FeedbackScreenshotSize,
  [ScreenshotProblem.Dimensions]: ErrorReason.FeedbackScreenshotDimensions,
} as const satisfies Record<ScreenshotProblem, string>

const meta = {
  id: feedbackAttachments.id,
  feedbackId: feedbackAttachments.feedbackId,
  contentType: feedbackAttachments.contentType,
  width: feedbackAttachments.width,
  height: feedbackAttachments.height,
  byteSize: feedbackAttachments.byteSize,
}

interface MetaRow extends Omit<FeedbackScreenshot, 'contentType'> {
  feedbackId: string
  contentType: string
}

interface ToScreenshotProps {
  row: MetaRow
}

const toScreenshot = (props: ToScreenshotProps): FeedbackScreenshot => {
  const { row } = props

  return {
    id: row.id,
    contentType: row.contentType as FeedbackScreenshot['contentType'],
    width: row.width,
    height: row.height,
    byteSize: row.byteSize,
  }
}

export interface AddScreenshotProps {
  userId: string
  feedbackId: string
  bytes: Uint8Array
}

/**
 * Zrzut do własnego zgłoszenia, tuż po jego wysłaniu (najwyżej 3). Typ i wymiary sprawdzamy
 * z bajtów, a zapisujemy obraz bez metadanych (np. położenia GPS z aparatu w telefonie).
 */
export async function addScreenshot(
  props: AddScreenshotProps,
): Promise<FeedbackScreenshot> {
  const { userId, feedbackId, bytes } = props

  const checked = screenshotProblem({ bytes })
  const isRejected = 'problem' in checked
  if (isRejected) {
    throw new ApiError(problemReason[checked.problem], ErrorCode.Validation)
  }

  const { info } = checked

  return database.transaction(async (transaction) => {
    const [report] = await transaction
      .select({ id: feedback.id, createdAt: feedback.createdAt })
      .from(feedback)
      .where(and(eq(feedback.id, feedbackId), eq(feedback.userId, userId)))
      .for('update')
    if (!report) {
      throw notFound()
    }

    const ageMinutes = (Date.now() - report.createdAt.getTime()) / 60_000
    const isLate = ageMinutes > SCREENSHOT_LIMITS.attachWithinMinutes
    if (isLate) {
      throw new ApiError(ErrorReason.FeedbackScreenshotLate, ErrorCode.Conflict)
    }

    const [attached] = await transaction
      .select({ n: count() })
      .from(feedbackAttachments)
      .where(eq(feedbackAttachments.feedbackId, report.id))
    const isFull = (attached?.n ?? 0) >= SCREENSHOT_LIMITS.perReport
    if (isFull) {
      throw new ApiError(
        ErrorReason.FeedbackScreenshotLimit,
        ErrorCode.Conflict,
      )
    }

    const clean = stripScreenshotMetadata({ bytes, type: info.type })
    const [created] = await transaction
      .insert(feedbackAttachments)
      .values({
        feedbackId: report.id,
        contentType: info.type,
        width: info.width,
        height: info.height,
        byteSize: clean.length,
        data: Buffer.from(clean),
      })
      .returning(meta)

    return toScreenshot({ row: created! })
  })
}

export interface ScreenshotsOfProps {
  feedbackIds: ReadonlyArray<string>
}

/** Opisy zrzutów (bez bajtów) do listy zgłoszeń, pogrupowane po zgłoszeniu. */
export async function screenshotsOf(props: ScreenshotsOfProps) {
  const { feedbackIds } = props

  const byReport = new Map<string, Array<FeedbackScreenshot>>()
  const hasNone = feedbackIds.length === 0
  if (hasNone) {
    return byReport
  }

  const rows = await database
    .select(meta)
    .from(feedbackAttachments)
    .where(inArray(feedbackAttachments.feedbackId, [...feedbackIds]))
    .orderBy(asc(feedbackAttachments.createdAt))

  for (const row of rows) {
    const list = byReport.get(row.feedbackId) ?? []

    list.push(toScreenshot({ row }))
    byReport.set(row.feedbackId, list)
  }

  return byReport
}

export interface ReadScreenshotProps {
  feedbackId: string
  screenshotId: string
  authorId: string | null
}

/** Bajty zrzutu: autor zgłoszenia (`authorId`) albo admin (`authorId` = null). */
export async function readScreenshot(props: ReadScreenshotProps) {
  const { feedbackId, screenshotId, authorId } = props

  const authorIdFilter = authorId ? eq(feedback.userId, authorId) : undefined

  const [row] = await database
    .select({
      contentType: feedbackAttachments.contentType,
      data: feedbackAttachments.data,
    })
    .from(feedbackAttachments)
    .innerJoin(feedback, eq(feedback.id, feedbackAttachments.feedbackId))
    .where(
      and(
        eq(feedbackAttachments.id, screenshotId),
        eq(feedbackAttachments.feedbackId, feedbackId),
        authorIdFilter,
      ),
    )
  if (!row) {
    throw notFound()
  }

  return row
}
