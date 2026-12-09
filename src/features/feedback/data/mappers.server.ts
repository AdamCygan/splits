import type * as schema from '#/server/db/schema'
import type { FeedbackKind, FeedbackStatus } from '../domain/feedback'
import type { AdminFeedback, Feedback, FeedbackScreenshot } from './dto'

type Row = typeof schema.feedback.$inferSelect
type UserRow = typeof schema.users.$inferSelect

export interface ToFeedbackProps {
  row: Row
  screenshots?: Array<FeedbackScreenshot>
}

export const toFeedback = ({
  row,
  screenshots = [],
}: ToFeedbackProps): Feedback => ({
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

export interface ToAdminFeedbackProps {
  row: Row
  user: Pick<UserRow, 'id' | 'email' | 'displayName' | 'plan'>
  screenshots?: Array<FeedbackScreenshot>
}

export const toAdminFeedback = ({
  row,
  user,
  screenshots = [],
}: ToAdminFeedbackProps): AdminFeedback => ({
  ...toFeedback({ row, screenshots }),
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
