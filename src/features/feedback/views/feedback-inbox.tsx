import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from '@tanstack/react-router'
import { Button } from '#/components/ui/button'
import { Badge, Field, Select, Textarea } from '#/components/ui/controls'
import { Pagination } from '#/features/admin/views/pagination'
import { SectionHeader } from '#/features/settings/views/ui'
import { useFormat, useMessages } from '#/i18n/context'
import { fmt } from '#/i18n/format'
import { feedbackMessages } from '#/i18n/messages/feedback'
import {
  useFeedbackInbox,
  useUpdateFeedback,
} from '../controllers/use-feedback-inbox'
import { screenshotUrl } from '../controllers/screenshot-url'
import type { FeedbackInboxOptions } from '../controllers/use-feedback-inbox'
import type { AdminFeedback, AdminFeedbackFilter } from '../data/dto'
import {
  FEEDBACK_KINDS,
  FEEDBACK_STATUSES,
  browserLabel,
} from '../domain/feedback'
import type { FeedbackStatus } from '../domain/feedback'
import { STATUS_TONES } from './help-settings'
import { FeedbackInboxFilter } from '#/features/feedback/domain/feedback'

export type FeedbackInboxProps = FeedbackInboxOptions

/** Panel admina → Zgłoszenia: problemy i pomysły z aplikacji, odpowiedź idzie mailem. */
export function FeedbackInbox(props: FeedbackInboxProps) {
  const { filter, onFilter } = props

  const messages = useMessages({ dictionary: feedbackMessages })
  const viewModel = useFeedbackInbox({ filter, onFilter })

  const noItems = viewModel.items.length === 0

  const pendingView = viewModel.pending ? (
    <div aria-hidden className="h-40 animate-pulse rounded-2xl bg-muted" />
  ) : noItems ? (
    <p className="rounded-2xl border border-line bg-surface px-6 py-8 text-ink-soft">
      {messages.admin.empty}
    </p>
  ) : (
    <ul className="space-y-4">
      {viewModel.items.map((report) => (
        <ReportCard key={`${report.id}-${report.updatedAt}`} report={report} />
      ))}
    </ul>
  )

  return (
    <>
      <SectionHeader title={messages.admin.title} lead={messages.admin.lead} />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Field label={messages.admin.filters.status} className="w-44">
          {(control) => (
            <Select
              {...control}
              value={viewModel.filter.status ?? ''}
              onChange={(event) =>
                viewModel.setStatus(
                  (event.target.value ||
                    undefined) as AdminFeedbackFilter['status'],
                )
              }
            >
              <option value="">{messages.admin.filters.allStatuses}</option>
              <option value={FeedbackInboxFilter.Open}>
                {messages.admin.filters.open}
              </option>
              {FEEDBACK_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {messages.statuses[status]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={messages.admin.filters.kind} className="w-48">
          {(control) => (
            <Select
              {...control}
              value={viewModel.filter.kind ?? ''}
              onChange={(event) =>
                viewModel.setKind(
                  (event.target.value ||
                    undefined) as AdminFeedbackFilter['kind'],
                )
              }
            >
              <option value="">{messages.admin.filters.allKinds}</option>
              {FEEDBACK_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {messages.dialog.kinds[kind]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <p role="status" className="pb-2 text-sm text-ink-soft">
          {fmt({
            template: messages.admin.count,
            variables: {
              new: viewModel.open.new,
              inProgress: viewModel.open.inProgress,
            },
          })}
        </p>
      </div>
      {pendingView}
      <div className="mt-4 flex justify-end">
        <Pagination
          page={viewModel.page}
          pages={viewModel.pages}
          onPage={viewModel.setPage}
        />
      </div>
    </>
  )
}

interface ReportCardProps {
  report: AdminFeedback
}

function ReportCard(props: ReportCardProps) {
  const { report } = props

  const messages = useMessages({ dictionary: feedbackMessages })
  const format = useFormat()
  const save = useUpdateFeedback({ report })
  const [status, setStatus] = useState<FeedbackStatus>(report.status)
  const [reply, setReply] = useState(report.reply ?? '')
  const [note, setNote] = useState(report.note ?? '')

  const submit = (formEvent: FormEvent) => {
    formEvent.preventDefault()
    save.mutate({
      status,
      reply: reply.trim() || null,
      note: note.trim() || null,
    })
  }

  const hasScreenshots = report.screenshots.length > 0

  return (
    <li className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Badge tone={STATUS_TONES[report.status]}>
          {messages.statuses[report.status]}
        </Badge>
        <span className="font-medium">
          {messages.dialog.kinds[report.kind]}
        </span>
        <span className="text-ink-soft">
          {format.day(report.createdAt.slice(0, 10), { year: true })}
        </span>
      </div>
      <p className="mt-3 whitespace-pre-wrap break-words">{report.message}</p>
      {hasScreenshots && (
        <ul
          aria-label={messages.admin.screenshots}
          className="mt-4 flex flex-wrap gap-3"
        >
          {report.screenshots.map((screenshot, index) => {
            const url = screenshotUrl({
              feedbackId: report.id,
              screenshotId: screenshot.id,
              asAdmin: true,
            })
            const label = fmt({
              template: messages.dialog.screenshots.preview,
              variables: {
                n: index + 1,
              },
            })

            return (
              <li key={screenshot.id}>
                <a
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block rounded-lg"
                >
                  <img
                    src={url}
                    alt={`${label}, ${screenshot.width}×${screenshot.height}`}
                    loading="lazy"
                    className="h-24 w-36 rounded-lg border border-line object-cover object-top"
                  />
                </a>
              </li>
            )
          })}
        </ul>
      )}
      <dl className="mt-4 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
        <dt className="text-ink-soft">{messages.admin.from}</dt>
        <dd>
          <Link
            to="/app/admin/users/$id"
            params={{ id: report.user.id }}
            className="underline underline-offset-4"
          >
            {report.user.email}
          </Link>{' '}
          <span className="text-ink-soft">({report.user.plan})</span>
        </dd>
        {report.page && (
          <>
            <dt className="text-ink-soft">{messages.admin.page}</dt>
            <dd className="break-all">{report.page}</dd>
          </>
        )}
        {report.userAgent && (
          <>
            <dt className="text-ink-soft">{messages.admin.browser}</dt>
            <dd title={report.userAgent}>
              {browserLabel({ userAgent: report.userAgent })}
            </dd>
          </>
        )}
      </dl>
      <form
        onSubmit={submit}
        className="mt-5 grid gap-4 border-t border-line pt-5 lg:grid-cols-[12rem_1fr_1fr]"
      >
        <Field label={messages.admin.status}>
          {(control) => (
            <Select
              {...control}
              value={status}
              onChange={(event) =>
                setStatus(event.target.value as FeedbackStatus)
              }
            >
              {FEEDBACK_STATUSES.map((feedbackStatus) => (
                <option key={feedbackStatus} value={feedbackStatus}>
                  {messages.statuses[feedbackStatus]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={messages.admin.reply} hint={messages.admin.replyHint}>
          {(control) => (
            <Textarea
              {...control}
              rows={3}
              maxLength={4000}
              value={reply}
              onChange={(event) => setReply(event.target.value)}
            />
          )}
        </Field>
        <Field label={messages.admin.note} hint={messages.admin.noteHint}>
          {(control) => (
            <Textarea
              {...control}
              rows={3}
              maxLength={2000}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          )}
        </Field>
        <div className="lg:col-span-3">
          <Button
            type="submit"
            disabled={save.isPending}
            aria-busy={save.isPending}
          >
            {messages.admin.save}
          </Button>
        </div>
      </form>
    </li>
  )
}
