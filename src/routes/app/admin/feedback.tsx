import { createFileRoute } from '@tanstack/react-router'
import type { AdminFeedbackFilter } from '#/features/feedback/data/dto'
import {
  FEEDBACK_KINDS,
  FEEDBACK_STATUSES,
  FeedbackInboxFilter,
} from '#/features/feedback/domain/feedback'
import { FeedbackInbox } from '#/features/feedback/views/feedback-inbox'

const STATUS_FILTERS: ReadonlyArray<string> = [
  ...FEEDBACK_STATUSES,
  FeedbackInboxFilter.Open,
]

interface ParseFilterProps {
  search: Record<string, unknown>
}

/** Filtry skrzynki z adresu strony; domyślnie otwarte zgłoszenia. */
const parseFilter = (props: ParseFilterProps): AdminFeedbackFilter => {
  const { search } = props

  const isAll = search.status === FeedbackInboxFilter.All
  const isStringInSTATUSFILTERS = STATUS_FILTERS.includes(String(search.status))

  const statusFilter = isAll
    ? undefined
    : isStringInSTATUSFILTERS
      ? (search.status as AdminFeedbackFilter['status'])
      : FeedbackInboxFilter.Open
  const isKindInFEEDBACKKINDS = FEEDBACK_KINDS.includes(search.kind as never)

  const optionalKind = isKindInFEEDBACKKINDS
    ? { kind: search.kind as AdminFeedbackFilter['kind'] }
    : {}
  const hasManyNumber = Number(search.page) > 1

  const optionalPage = hasManyNumber
    ? { page: Math.floor(Number(search.page)) }
    : {}

  return {
    status: statusFilter,
    ...optionalKind,
    ...optionalPage,
  }
}

export const Route = createFileRoute('/app/admin/feedback')({
  validateSearch: (search: Record<string, unknown>) => parseFilter({ search }),
  component: AdminFeedbackRoute,
})

function AdminFeedbackRoute() {
  const filter = Route.useSearch()
  const navigate = Route.useNavigate()

  return (
    <FeedbackInbox
      filter={filter}
      onFilter={(next) =>
        void navigate({
          search: {
            ...next,
            status: next.status ?? FeedbackInboxFilter.All,
          } as never,
          replace: true,
        })
      }
    />
  )
}
