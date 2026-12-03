import type * as schema from '#/server/db/schema'
import type { FeedbackKind, FeedbackStatus } from '../domain/feedback'
import type { AdminFeedback, Feedback, FeedbackScreenshot } from './dto'

type Row = typeof schema.feedback.$inferSelect
type UserRow = typeof schema.users.$inferSelect

export const toFeedback = (
  row: Row,
  screenshots: Array<FeedbackScreenshot> = [],
): Feedback => ({
  id: row.id,
  kind: row.kind as FeedbackKind,
  message: row.message,
  page: row.page,
  status: row.status as FeedbackStatus,
  reply: row.reply,
  repliedAt: row.repliedAt?.toISOString() ?? null,
  createdAt: row.createdAt.toISOString(),
  screenshots,
})

export const toAdminFeedback = (
  row: Row,
  user: Pick<UserRow, 'id' | 'email' | 'displayName' | 'plan'>,
  screenshots: Array<FeedbackScreenshot> = [],
): AdminFeedback => ({
  ...toFeedback(row, screenshots),
  userAgent: row.userAgent,
  note: row.note,
  updatedAt: row.updatedAt.toISOString(),
  user: {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    plan: user.plan,
  },
})
