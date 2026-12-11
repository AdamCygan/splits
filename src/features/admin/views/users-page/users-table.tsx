import { Link } from '@tanstack/react-router'
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'
import { Badge, BadgeTone } from '#/components/ui/controls'
import {
  Fact,
  Facts,
  RecordCard,
  RecordList,
  SortPicker,
} from '#/components/ui/record-cards'
import type { SortOption } from '#/components/ui/record-cards'
import type { AdminUser } from '#/features/admin/data/dto'
import { AdminUserSort } from '#/features/admin/domain/admin'
import { isPaymentProblem } from '#/features/billing/domain/stripe-statuses'
import { useFormat, useI18n, useMessages } from '#/i18n/context'
import { fmt, formatDate } from '#/i18n/format'
import { adminMessages } from '#/i18n/messages/admin'
import { cn } from '#/lib/utils'
import { Pagination } from '../pagination'
import type { UsersPageViewModel } from '../../controllers/use-users-page'
import { isAdmin } from '#/shared/domain/roles'
import { SortDir } from '#/shared/domain/sort'
import { PLAN_NAMES } from '#/features/billing/domain/plans'
import { PlanCode } from '#/features/auth/data/dto'

export const planTone: Readonly<Record<PlanCode, BadgeTone>> = {
  [PlanCode.Free]: BadgeTone.Muted,
  [PlanCode.Pro]: BadgeTone.Info,
  [PlanCode.Lifetime]: BadgeTone.Success,
}

export interface UsersTableProps {
  viewModel: UsersPageViewModel
}

/** Lista kont z sortowaniem po kolumnach; nazwa konta prowadzi do jego strony. */
export function UsersTable(props: UsersTableProps) {
  const { viewModel } = props

  const messages = useMessages({ dictionary: adminMessages })
  const format = useFormat()
  const columns = messages.columns
  const sortOptions: ReadonlyArray<SortOption<AdminUserSort>> = [
    { value: AdminUserSort.Created, label: columns.joined },
    { value: AdminUserSort.Name, label: columns.user },
    { value: AdminUserSort.Plan, label: columns[AdminUserSort.Plan] },
    { value: AdminUserSort.LastLogin, label: columns[AdminUserSort.LastLogin] },
    {
      value: AdminUserSort.LastActive,
      label: columns[AdminUserSort.LastActive],
    },
    { value: AdminUserSort.Entries, label: columns[AdminUserSort.Entries] },
  ]

  const noUsers = viewModel.users.length === 0

  const usersPendingView = viewModel.usersPending ? (
    <div role="status" className="space-y-3 p-5">
      {[0, 1, 2, 3].map((index) => (
        <div
          key={index}
          aria-hidden
          className="h-12 animate-pulse rounded-lg bg-muted"
        />
      ))}
    </div>
  ) : noUsers ? (
    <p className="px-5 py-8 text-ink-soft sm:px-6">{messages.empty}</p>
  ) : (
    <>
      <SortPicker
        options={sortOptions}
        column={viewModel.sort.sort}
        direction={viewModel.sort.dir}
        onSort={viewModel.toggleSort}
        className="border-b border-line px-5 py-3"
      />
      <RecordList label={messages.title}>
        {viewModel.users.map((user) => (
          <UserCard key={user.id} user={user} me={user.id === viewModel.meId} />
        ))}
      </RecordList>
      <div
        className="relative hidden overflow-x-auto sm:block"
        role="region"
        tabIndex={0}
        aria-label={messages.title}
      >
        <table className="w-full min-w-[52rem] text-[0.9375rem]">
          <thead>
            <tr className="text-left text-sm text-ink-soft">
              <SortHeader
                viewModel={viewModel}
                column={AdminUserSort.Name}
                label={messages.columns.user}
                first
              />
              <SortHeader
                viewModel={viewModel}
                column={AdminUserSort.Plan}
                label={messages.columns[AdminUserSort.Plan]}
              />
              <SortHeader
                viewModel={viewModel}
                column={AdminUserSort.Created}
                label={messages.columns.joined}
              />
              <SortHeader
                viewModel={viewModel}
                column={AdminUserSort.LastLogin}
                label={messages.columns[AdminUserSort.LastLogin]}
              />
              <SortHeader
                viewModel={viewModel}
                column={AdminUserSort.LastActive}
                label={messages.columns[AdminUserSort.LastActive]}
              />
              <SortHeader
                viewModel={viewModel}
                column={AdminUserSort.Entries}
                label={messages.columns[AdminUserSort.Entries]}
                numeric
                last
              />
            </tr>
          </thead>
          <tbody>
            {viewModel.users.map((user) => (
              <UserRow
                key={user.id}
                user={user}
                me={user.id === viewModel.meId}
              />
            ))}
          </tbody>
        </table>
      </div>
    </>
  )

  return (
    <div
      aria-busy={viewModel.usersFetching}
      className="overflow-hidden rounded-2xl border border-line bg-surface"
    >
      {usersPendingView}
      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-3 text-sm sm:px-6">
        <p role="status" className="text-ink-soft">
          {format.plural(messages.total, viewModel.total)}
        </p>
        <Pagination
          page={viewModel.page}
          pages={viewModel.pages}
          onPage={viewModel.setPage}
        />
      </footer>
    </div>
  )
}

interface UserRowProps {
  user: AdminUser
  me: boolean
}

interface DayProps {
  value: string | null
}

function UserRow(props: UserRowProps) {
  const { user, me } = props

  const messages = useMessages({ dictionary: adminMessages })
  const format = useFormat()
  const { locale } = useI18n()

  const day = (props: DayProps) => {
    const { value } = props

    const dayText = value
      ? formatDate({ locale, date: new Date(value) })
      : messages.never

    return dayText
  }

  return (
    <tr className="row-hover border-t border-line">
      <th
        scope="row"
        className="max-w-[22rem] px-5 py-3 text-left font-normal sm:px-6"
      >
        <UserHeading user={user} me={me} />
      </th>
      <td className="px-3 py-3">
        <Badge tone={planTone[user.plan]}>{PLAN_NAMES[user.plan]}</Badge>
      </td>
      <td className="px-3 py-3 whitespace-nowrap">
        {day({ value: user.createdAt })}
      </td>
      <td className="px-3 py-3 whitespace-nowrap">
        {day({ value: user.lastLoginAt })}
      </td>
      <td className="px-3 py-3 whitespace-nowrap">
        {day({ value: user.lastActiveAt })}
      </td>
      <td className="px-5 py-3 text-right tabular-nums sm:px-6">
        {format.number(user.entries, 0)}
      </td>
    </tr>
  )
}

interface DayParams {
  value: string | null
}

/** Konto na telefonie: nazwa z odznakami, e-mail, plan, daty i liczba wpisów. */
function UserCard(props: UserRowProps) {
  const { user, me } = props

  const messages = useMessages({ dictionary: adminMessages })
  const format = useFormat()
  const { locale } = useI18n()
  const columns = messages.columns

  const day = (props: DayParams) => {
    const { value } = props

    const dayText = value
      ? formatDate({ locale, date: new Date(value) })
      : messages.never

    return dayText
  }

  return (
    <RecordCard>
      <UserHeading user={user} me={me} />
      <Facts className="text-sm">
        <Fact label={columns[AdminUserSort.Plan]}>
          <Badge tone={planTone[user.plan]}>{PLAN_NAMES[user.plan]}</Badge>
        </Fact>
        <Fact label={columns[AdminUserSort.Entries]}>
          {format.number(user.entries, 0)}
        </Fact>
        <Fact label={columns.joined}>{day({ value: user.createdAt })}</Fact>
        <Fact label={columns[AdminUserSort.LastLogin]}>
          {day({ value: user.lastLoginAt })}
        </Fact>
        <Fact label={columns[AdminUserSort.LastActive]}>
          {day({ value: user.lastActiveAt })}
        </Fact>
      </Facts>
    </RecordCard>
  )
}

/** Nazwa konta (link do jego strony) z odznakami i adresem e-mail. */
function UserHeading(props: UserRowProps) {
  const { user, me } = props

  const messages = useMessages({ dictionary: adminMessages })

  const ownerView = user.isOwner ? (
    <Badge tone={BadgeTone.Success}>{messages.badges.owner}</Badge>
  ) : (
    isAdmin({ roles: user.roles }) && (
      <Badge tone={BadgeTone.Info}>{messages.badges.admin}</Badge>
    )
  )

  const hasPaymentProblem = isPaymentProblem({
    status: user.subscription?.status,
  })
  const noEmailVerifiedAndNotIsDemo = !user.emailVerified && !user.isDemo

  return (
    <>
      <span className="flex flex-wrap items-center gap-1.5">
        <Link
          to="/app/admin/users/$id"
          params={{ id: user.id }}
          className="truncate font-semibold underline-offset-4 hover:underline"
        >
          {user.displayName}
        </Link>
        {me && <Badge tone={BadgeTone.Muted}>{messages.badges.you}</Badge>}
        {ownerView}
        {user.isDemo && (
          <Badge tone={BadgeTone.Muted}>{messages.badges.demo}</Badge>
        )}
        {user.disabledAt && (
          <Badge tone={BadgeTone.Warning}>{messages.badges.blocked}</Badge>
        )}
        {hasPaymentProblem && (
          <Badge tone={BadgeTone.Warning}>
            {messages.badges.paymentProblem}
          </Badge>
        )}
        {noEmailVerifiedAndNotIsDemo && (
          <Badge tone={BadgeTone.Muted}>{messages.badges.unverified}</Badge>
        )}
        {user.twoFactor && (
          <Badge tone={BadgeTone.Muted}>{messages.badges.twoFactor}</Badge>
        )}
      </span>
      <span className="block truncate text-sm text-ink-soft">{user.email}</span>
    </>
  )
}

interface SortHeaderProps {
  viewModel: UsersPageViewModel
  column: AdminUserSort
  label: string
  numeric?: boolean
  first?: boolean
  last?: boolean
}

/** Nagłówek kolumny z przyciskiem sortowania i aria-sort. */
function SortHeader(props: SortHeaderProps) {
  const { viewModel, column, label, numeric, first, last } = props

  const messages = useMessages({ dictionary: adminMessages }).columns
  const active = viewModel.sort.sort === column
  const isAsc = viewModel.sort.dir === SortDir.Asc

  const Icon = !active ? ArrowUpDown : isAsc ? ArrowUp : ArrowDown
  const headerCellAriaSort = active
    ? isAsc
      ? 'ascending'
      : 'descending'
    : undefined
  const firstClasses = first ? 'px-5 sm:px-6' : last ? 'px-5 sm:px-6' : 'px-3'

  return (
    <th
      scope="col"
      aria-sort={headerCellAriaSort}
      className={cn(
        'py-1.5 font-medium whitespace-nowrap',
        firstClasses,
        numeric && 'text-right',
      )}
    >
      <button
        type="button"
        onClick={() => viewModel.toggleSort(column)}
        className={cn(
          'inline-flex min-h-9 items-center gap-1 rounded hover:text-ink',
          active && 'text-ink',
        )}
      >
        {label}
        <Icon aria-hidden className="size-3.5" />
        <span className="sr-only">
          , {fmt({ template: messages.sortBy, variables: { column: label } })}
        </span>
      </button>
    </th>
  )
}
