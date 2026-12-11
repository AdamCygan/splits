import { keepPreviousData, queryOptions } from '@tanstack/react-query'
import { unwrap } from '#/lib/api-client'
import { feedbackApi } from './api'
import type { AdminFeedbackFilter } from '../dto'
import { FeedbackStatus } from '#/features/feedback/domain/feedback'
import { feedbackKeys } from './query-keys'

export const myFeedbackQuery = queryOptions({
  queryKey: feedbackKeys.mine,
  queryFn: () => unwrap({ promise: feedbackApi.mine() }),
})

export interface AdminFeedbackQueryProps {
  filter: AdminFeedbackFilter
}

export const adminFeedbackQuery = (props: AdminFeedbackQueryProps) => {
  const { filter } = props

  return queryOptions({
    queryKey: feedbackKeys.admin(filter),
    queryFn: () => unwrap({ promise: feedbackApi.admin.list(filter) }),
    placeholderData: keepPreviousData,
  })
}

/** Ile zgłoszeń czeka (nowe + w toku), odświeżane co minutę. */
export const adminFeedbackOpenQuery = queryOptions({
  queryKey: feedbackKeys.adminOpen,
  queryFn: async () =>
    (
      await unwrap({
        promise: feedbackApi.admin.list({ status: FeedbackStatus.New }),
      })
    ).open,
  refetchInterval: 60_000,
  retry: false,
})
