import { and, count, desc, eq, inArray, sql } from 'drizzle-orm'
import type { SQL } from 'drizzle-orm'
import type { z } from 'zod'
import {
  localeOf,
  notify,
} from '#/features/account/data/server/notifications.server'
import { log } from '#/features/admin/data/server/audit-log.server'
import type { UserRow } from '#/features/admin/data/server/accounts.server'
import { database } from '#/server/db/client'
import { feedback, users } from '#/server/db/schema'
import { accountEmail, sendEmail, EmailKind } from '#/server/email'
import { serverEnv } from '#/server/env'
import { notFound } from '#/server/http/errors'
import { feedbackPage, feedbackUserAgent } from '../../domain/feedback'
import type {
  adminFeedbackChangeInput,
  adminFeedbackFilterInput,
  feedbackInput,
} from './inputs.server'
import { toAdminFeedback, toFeedback } from './mappers.server'
import { screenshotsOf } from './screenshots.server'
import { AdminActionKind } from '#/features/admin/domain/admin'
import { Locale } from '#/i18n/config'
import {
  FeedbackInboxFilter,
  FeedbackStatus,
} from '#/features/feedback/domain/feedback'

export type FeedbackBody = z.infer<typeof feedbackInput>
export type AdminFeedbackFilterBody = z.infer<typeof adminFeedbackFilterInput>
export type AdminFeedbackChangeBody = z.infer<typeof adminFeedbackChangeInput>

const PAGE_SIZE = 25

export interface CreateFeedbackProps {
  userId: string
  input: FeedbackBody
}

/** Nowe zgłoszenie użytkownika; właściciele aplikacji (ADMIN_EMAILS) dostają powiadomienie. */
export async function createFeedback(props: CreateFeedbackProps) {
  const { userId, input } = props

  const reportedPage = input.page ? feedbackPage({ path: input.page }) : null
  const userAgent = input.userAgent
    ? feedbackUserAgent({ userAgent: input.userAgent })
    : null

  const [row] = await database
    .insert(feedback)
    .values({
      userId,
      kind: input.kind,
      message: input.message,
      page: reportedPage,
      userAgent,
    })
    .returning()

  await notifyOwners({ userId, row: row! }).catch((error: unknown) =>
    console.error('[feedback] owner notification failed', error),
  )

  return toFeedback({ row: row! })
}

interface NotifyOwnersProps {
  userId: string
  row: typeof feedback.$inferSelect
}

async function notifyOwners(props: NotifyOwnersProps) {
  const { userId, row } = props

  const owners = [...serverEnv.adminEmails]
  const hasNoOwners = owners.length === 0
  if (hasNoOwners) {
    return
  }

  const [author] = await database
    .select({ email: users.email, plan: users.plan, isDemo: users.isDemo })
    .from(users)
    .where(eq(users.id, userId))
  // Konta demo to anonimowi goście: ich zgłoszenia widać w panelu, ale bez maili.
  const isAnonymousOrDemo = !author || author.isDemo
  if (isAnonymousOrDemo) {
    return
  }

  const ownerLocales = await database
    .select({ id: users.id, email: users.email })
    .from(users)
    .where(inArray(sql`lower(${users.email})`, owners))

  await Promise.all(
    owners.map(async (to) => {
      const owner = ownerLocales.find(
        (candidate) => candidate.email.toLowerCase() === to,
      )
      const locale = owner ? await localeOf({ userId: owner.id }) : Locale.En

      await sendEmail({
        email: accountEmail({
          kind: EmailKind.FeedbackNew,
          locale,
          to,
          variables: {
            email: author.email,
            plan: author.plan,
            kind: row.kind,
            page: row.page ?? '—',
            message: row.message,
            link: `${serverEnv.appUrl}/app/admin/feedback`,
          },
        }),
      })
    }),
  )
}

export interface ListMyFeedbackProps {
  userId: string
}

/** Moje zgłoszenia, od najnowszych. */
export async function listMyFeedback(props: ListMyFeedbackProps) {
  const { userId } = props

  const rows = await database
    .select()
    .from(feedback)
    .where(eq(feedback.userId, userId))
    .orderBy(desc(feedback.createdAt))
    .limit(100)
  const screenshots = await screenshotsOf({
    feedbackIds: rows.map((row) => row.id),
  })

  return rows.map((row) =>
    toFeedback({ row, screenshots: screenshots.get(row.id) }),
  )
}

interface FilterWhereProps {
  filter: AdminFeedbackFilterBody
}

const filterWhere = (props: FilterWhereProps): SQL | undefined => {
  const { filter } = props

  const status = filter.status
  const isOpen = status === FeedbackInboxFilter.Open

  const openFilter = isOpen
    ? inArray(feedback.status, [FeedbackStatus.New, FeedbackStatus.InProgress])
    : status
      ? eq(feedback.status, status)
      : undefined
  const kindFilter = filter.kind ? eq(feedback.kind, filter.kind) : undefined

  return and(openFilter, kindFilter)
}

export interface ListFeedbackProps {
  filter: AdminFeedbackFilterBody
}

/** Skrzynka zgłoszeń (admin): filtry, stronicowanie i liczniki otwartych. */
export async function listFeedback(props: ListFeedbackProps) {
  const { filter } = props

  const where = filterWhere({ filter })
  const [[total], rows, [open]] = await Promise.all([
    database.select({ n: count() }).from(feedback).where(where),
    database
      .select({ row: feedback, user: users })
      .from(feedback)
      .innerJoin(users, eq(users.id, feedback.userId))
      .where(where)
      .orderBy(desc(feedback.createdAt))
      .limit(PAGE_SIZE)
      .offset((filter.page - 1) * PAGE_SIZE),
    database
      .select({
        new: sql<number>`count(*) filter (where ${feedback.status} = 'new')::int`,
        inProgress: sql<number>`count(*) filter (where ${feedback.status} = 'in_progress')::int`,
      })
      .from(feedback),
  ])
  const screenshots = await screenshotsOf({
    feedbackIds: rows.map(({ row }) => row.id),
  })

  const items = rows.map(({ row, user }) =>
    toAdminFeedback({ row, user, screenshots: screenshots.get(row.id) }),
  )
  const totalValue = total?.n ?? 0

  return {
    items,
    total: totalValue,
    page: filter.page,
    pageSize: PAGE_SIZE,
    open: { new: open?.new ?? 0, inProgress: open?.inProgress ?? 0 },
  }
}

export interface UpdateFeedbackProps {
  admin: UserRow
  id: string
  change: AdminFeedbackChangeBody
}

/**
 * Zmiana stanu, odpowiedź albo notatka (admin). Nowa odpowiedź idzie do użytkownika mailem;
 * każda zmiana trafia do dziennika działań.
 */
export async function updateFeedback(props: UpdateFeedbackProps) {
  const { admin, id, change } = props

  const { row, user, replied } = await database.transaction(
    async (transaction) => {
      const [found] = await transaction
        .select({ row: feedback, user: users })
        .from(feedback)
        .innerJoin(users, eq(users.id, feedback.userId))
        .where(eq(feedback.id, id))
      if (!found) {
        throw notFound()
      }

      const replyChanged =
        change.reply !== undefined && change.reply !== found.row.reply
      const optionalStatus = change.status ? { status: change.status } : {}
      const hasNote = change.note !== undefined

      const optionalNote = hasNote ? { note: change.note } : {}
      const repliedAt = change.reply ? new Date() : null

      const optionalReplyFields = replyChanged
        ? {
            reply: change.reply,
            repliedAt,
          }
        : {}

      const [updated] = await transaction
        .update(feedback)
        .set({
          ...optionalStatus,
          ...optionalNote,
          ...optionalReplyFields,
        })
        .where(eq(feedback.id, id))
        .returning()
      const changesStatus = change.status && change.status !== found.row.status
      if (changesStatus) {
        await log({
          transaction,
          admin,
          target: found.user,
          action: AdminActionKind.FeedbackUpdated,
          detail: change.status,
        })
      }

      const sendsReply = replyChanged && change.reply
      if (sendsReply) {
        await log({
          transaction,
          admin,
          target: found.user,
          action: AdminActionKind.FeedbackReplied,
        })
      }

      const wasReplied = replyChanged && Boolean(change.reply)

      return {
        row: updated!,
        user: found.user,
        replied: wasReplied,
      }
    },
  )
  if (replied) {
    await notify({
      user,
      kind: EmailKind.FeedbackReply,
      variables: {
        message: row.message.slice(0, 500),
        reply: row.reply ?? '',
        link: `${serverEnv.appUrl}/app/settings/help`,
      },
    }).catch((error: unknown) =>
      console.error('[feedback] reply e-mail failed', error),
    )
  }

  const screenshots = await screenshotsOf({ feedbackIds: [row.id] })

  return toAdminFeedback({ row, user, screenshots: screenshots.get(row.id) })
}
