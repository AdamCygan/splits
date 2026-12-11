import { PRO_PRICES, BillingInterval } from '#/features/billing/domain/plans'
import { toCsv } from '#/shared/domain/csv'
import { rolesLabel } from '#/shared/domain/roles'
import { SortDir } from '#/shared/domain/sort'

/** Rodzaje wpisów w dzienniku zmian panelu admina (filtr i opisy w panelu). */
export enum AdminActionKind {
  PlanChanged = 'plan.changed',
  RoleChanged = 'role.changed',
  UserBlocked = 'user.blocked',
  UserUnblocked = 'user.unblocked',
  SessionsRevoked = 'sessions.revoked',
  SessionRevoked = 'session.revoked',
  EmailVerificationSent = 'email.verification_sent',
  EmailChangeCanceled = 'email.change_canceled',
  TwoFactorDisabled = 'two_factor.disabled',
  InvoicesViewed = 'invoices.viewed',
  UsersExported = 'users.exported',
  UserDeleted = 'user.deleted',
  FeedbackUpdated = 'feedback.updated',
  FeedbackReplied = 'feedback.replied',
}

export const ADMIN_ACTION_KINDS = Object.values(AdminActionKind)

export interface MonthlyRecurringProps {
  monthly: number
  yearly: number
}

/**
 * Miesięczny przychód cykliczny (MRR) w centach USD: subskrypcje miesięczne po pełnej cenie,
 * roczne rozłożone na 12 miesięcy. Cena katalogowa z VAT, bez rabatów i zwrotów.
 */
export const monthlyRecurring = (props: MonthlyRecurringProps) => {
  const { monthly, yearly } = props

  return Math.round(
    monthly * PRO_PRICES[BillingInterval.Month] * 100 +
      (yearly * PRO_PRICES[BillingInterval.Year] * 100) / 12,
  )
}

export interface ConversionRateProps {
  paid: number
  users: number
}

/** Odsetek płacących kont (0–100, jedno miejsce po przecinku); 0 bez kont. */
export const conversionRate = (props: ConversionRateProps) => {
  const { paid, users } = props

  const hasUsers = users > 0

  const ratePercent = hasUsers ? Math.round((paid / users) * 1000) / 10 : 0

  return ratePercent
}

/** Statusy Stripe z nieudaną płatnością, przy których subskrypcja jeszcze trwa. */
export const PAYMENT_PROBLEM_STATUSES = ['past_due', 'unpaid'] as const

export interface IsPaymentProblemProps {
  status: string | null | undefined
}

export const isPaymentProblem = (props: IsPaymentProblemProps) => {
  const { status } = props

  return (PAYMENT_PROBLEM_STATUSES as ReadonlyArray<string>).includes(
    status ?? '',
  )
}

/** Kolumny, po których da się sortować listę kont. */
export enum AdminUserSort {
  Created = 'created',
  Name = 'name',
  Email = 'email',
  Plan = 'plan',
  LastLogin = 'lastLogin',
  LastActive = 'lastActive',
  Entries = 'entries',
}

export const ADMIN_USER_SORTS = Object.values(AdminUserSort)

export interface AdminSortState {
  sort: AdminUserSort
  dir: SortDir
}

export interface NextAdminSortProps {
  current: AdminSortState
  sort: AdminUserSort
}

/** Klik w nagłówek: ta sama kolumna odwraca kierunek, nowa startuje od naturalnego (tekst A→Z, reszta malejąco). */
export function nextAdminSort(props: NextAdminSortProps): AdminSortState {
  const { current, sort } = props

  const isSameSort = current.sort === sort
  if (isSameSort) {
    const isAsc = current.dir === SortDir.Asc

    const dir = isAsc ? SortDir.Desc : SortDir.Asc

    return { sort, dir }
  }

  const isNameOrEmail =
    sort === AdminUserSort.Name || sort === AdminUserSort.Email

  const dir = isNameOrEmail ? SortDir.Asc : SortDir.Desc

  return { sort, dir }
}

/** Okresy bez aktywności do filtra „nieaktywni od …”. */
export const INACTIVE_DAY_OPTIONS = [7, 30, 90, 180, 365] as const

export interface AdminCsvSubscription {
  status: string
}

/** Wiersz eksportu listy kont (bez treści wpisów: tylko dane konta i liczniki). */
export interface AdminCsvUser {
  id: string
  username: string
  email: string
  displayName: string
  /** Role jako flagi bitowe; w CSV jako nazwy, np. client+admin. */
  roles: number
  plan: string
  isDemo: boolean
  disabledAt: string | null
  emailVerified: boolean
  twoFactor: boolean
  subscription: AdminCsvSubscription | null
  createdAt: string
  lastLoginAt: string | null
  lastActiveAt: string | null
  entries: number
}

export const ADMIN_CSV_HEAD = [
  'id',
  'username',
  'email',
  'display_name',
  'role',
  'plan',
  'status',
  'email_verified',
  'two_factor',
  'subscription_status',
  'created_at',
  'last_login_at',
  'last_entry_at',
  'entries',
] as const

export interface AdminUsersCsvProps {
  rows: ReadonlyArray<AdminCsvUser>
}

/** Lista kont jako CSV do arkusza (nagłówki po angielsku, daty w ISO 8601). */
export function adminUsersCsv(props: AdminUsersCsvProps) {
  const { rows } = props

  return toCsv({
    rows: [
      ADMIN_CSV_HEAD,
      ...rows.map((adminCsvUser) => {
        const demoLine = adminCsvUser.isDemo
          ? 'demo'
          : adminCsvUser.disabledAt
            ? 'blocked'
            : 'active'

        return [
          adminCsvUser.id,
          adminCsvUser.username,
          adminCsvUser.email,
          adminCsvUser.displayName,
          rolesLabel({ roles: adminCsvUser.roles }),
          adminCsvUser.plan,
          demoLine,
          adminCsvUser.emailVerified,
          adminCsvUser.twoFactor,
          adminCsvUser.subscription?.status ?? null,
          adminCsvUser.createdAt,
          adminCsvUser.lastLoginAt,
          adminCsvUser.lastActiveAt,
          adminCsvUser.entries,
        ]
      }),
    ],
  })
}

/** Okno potwierdzenia na stronie konta w panelu admina. */
export enum UserDialog {
  Block = 'block',
  Delete = 'delete',
  TwoFactor = 'twoFactor',
}
