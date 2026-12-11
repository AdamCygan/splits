import { z } from 'zod'
import { trimmed } from '#/server/http/inputs'
import {
  FEEDBACK_MESSAGE,
  FEEDBACK_REPLY_MAX,
  FEEDBACK_STATUSES,
} from '../../domain/feedback'
import {
  FeedbackStatus,
  FeedbackKind,
  FeedbackInboxFilter,
} from '#/features/feedback/domain/feedback'

export const feedbackInput = z.object({
  kind: z.enum(FeedbackKind),
  message: trimmed({ min: FEEDBACK_MESSAGE.min, max: FEEDBACK_MESSAGE.max }),
  page: z.string().max(2000).nullable().default(null),
  userAgent: z.string().max(1000).nullable().default(null),
})

export const adminFeedbackFilterInput = z.object({
  status: z.enum([...FEEDBACK_STATUSES, FeedbackInboxFilter.Open]).optional(),
  kind: z.enum(FeedbackKind).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
})

export const adminFeedbackChangeInput = z
  .object({
    status: z.enum(FeedbackStatus).optional(),
    reply: trimmed({ min: 1, max: FEEDBACK_REPLY_MAX }).nullable().optional(),
    note: trimmed({ min: 1, max: 2000 }).nullable().optional(),
  })
  .refine((patch) => Object.keys(patch).length > 0)
