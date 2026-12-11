import { useQuery } from '@tanstack/react-query'
import { useMessages } from '#/i18n/context'
import { fmt } from '#/i18n/format'
import { feedbackMessages } from '#/i18n/messages/feedback'
import { useDataMutation } from '#/shared/data/mutations'
import { feedbackApi } from '../data/client/api'
import type {
  AdminFeedback,
  AdminFeedbackChange,
  AdminFeedbackFilter,
} from '../data/dto'
import { adminFeedbackQuery } from '../data/client/queries'
import { feedbackKeys } from '#/features/feedback/data/client/query-keys'

export interface FeedbackInboxOptions {
  /** Filtry z adresu strony. */
  filter: AdminFeedbackFilter
  onFilter: (next: AdminFeedbackFilter) => void
}

export interface UpdateProps {
  patch: Partial<AdminFeedbackFilter>
}

/** ViewModel skrzynki zgłoszeń: filtry w adresie, stronicowanie, liczniki otwartych. */
export function useFeedbackInbox(props: FeedbackInboxOptions) {
  const { filter, onFilter } = props

  const inbox = useQuery(adminFeedbackQuery({ filter }))

  const update = (props: UpdateProps) => {
    const { patch } = props

    return onFilter({ ...filter, ...patch, page: patch.page })
  }

  const data = inbox.data

  const items = data?.items ?? []
  const total = data?.total ?? 0
  const open = data?.open ?? { new: 0, inProgress: 0 }
  const pageValue = filter.page ?? 1
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1
  const setStatus = (status: AdminFeedbackFilter['status']) =>
    update({ patch: { status } })
  const setKind = (kind: AdminFeedbackFilter['kind']) =>
    update({ patch: { kind } })
  const setPage = (page: number) => update({ patch: { page } })

  return {
    filter,
    items,
    pending: inbox.isPending,
    total,
    open,
    page: pageValue,
    pages,
    setStatus,
    setKind,
    setPage,
  }
}

export type FeedbackInboxViewModel = ReturnType<typeof useFeedbackInbox>

export interface UpdateFeedbackProps {
  report: AdminFeedback
}

/** Zapis stanu, odpowiedzi i notatki jednego zgłoszenia. */
export function useUpdateFeedback(props: UpdateFeedbackProps) {
  const { report } = props

  const messages = useMessages({ dictionary: feedbackMessages }).admin

  return useDataMutation({
    callback: (change: AdminFeedbackChange) =>
      feedbackApi.admin.update(report.id, change),
    options: {
      invalidate: [feedbackKeys.all],
      success: (_saved, change) => {
        const isNewReply = change.reply && change.reply !== report.reply

        const successMessage = isNewReply
          ? fmt({
              template: messages.replied,
              variables: { email: report.user.email },
            })
          : messages.saved

        return successMessage
      },
    },
  })
}
