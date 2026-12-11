import type * as schema from '#/server/db/schema'
import type { FeedbackKind, FeedbackStatus } from '../domain/feedback'
import type { AdminFeedback, Feedback, FeedbackScreenshot } from './dto'

type Row = typeof schema.feedback.$inferSelect
type UserRow = typeof schema.users.$inferSelect

export interface ToFeedbackProps {
  row: Row
  screenshots?: Array<FeedbackScreenshot>
}

export const toFeedback = (props: ToFeedbackProps): Feedback => {
  const { row, screenshots = [] } = props

  const repliedAt = row.repliedAt?.toISOString() ?? null
  const createdAt = row.createdAt.toISOString()

  return {
    id: row.id,
    kind: row.kind as FeedbackKind,
    message: row.message,
    page: row.page,
    status: row.status as FeedbackStatus,
    reply: row.reply,
    repliedAt,
    createdAt,
    screenshots,
  }
}

export interface ToAdminFeedbackProps {
  row: Row
  user: Pick<UserRow, 'id' | 'email' | 'displayName' | 'plan'>
  screenshots?: Array<FeedbackScreenshot>
}

export const toAdminFeedback = (props: ToAdminFeedbackProps): AdminFeedback => {
  const { row, user, screenshots = [] } = props

  const updatedAt = row.updatedAt.toISOString()

  return {
    ...toFeedback({ row, screenshots }),
    userAgent: row.userAgent,
    note: row.note,
    updatedAt,
    user: {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      plan: user.plan,
    },
  }
}
