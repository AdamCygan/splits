import {
  ADMIN_ACTION_KINDS,
  ADMIN_USER_SORTS,
} from '#/features/admin/domain/admin'
import type {
  AdminActionKind,
  AdminUserSort,
} from '#/features/admin/domain/admin'
import type {
  AdminActionFilter,
  AdminUserFilter,
} from '#/features/admin/data/dto'
import { PlanCode } from '#/features/auth/data/dto'
import {
  AccountStatusFilter,
  EmailFilter,
  PaymentFilter,
  TwoFactorFilter,
} from '#/features/admin/data/dto'
import { SortDir } from '#/shared/domain/sort'

export const PLANS: ReadonlyArray<PlanCode> = [
  PlanCode.Free,
  PlanCode.Pro,
  PlanCode.Lifetime,
]

interface OneOfProps<TValue extends string> {
  values: ReadonlyArray<TValue>
  value: unknown
}

const oneOf = <TValue extends string>(
  props: OneOfProps<TValue>,
): TValue | undefined => {
  const { values, value } = props

  const isValueInValues = values.includes(value as TValue)

  const allowedValue = isValueInValues ? (value as TValue) : undefined

  return allowedValue
}

interface TextProps {
  value: unknown
}

const text = (props: TextProps) => {
  const { value } = props

  const hasText = typeof value === 'string' && value.trim()

  const cleanText = hasText ? value.trim().slice(0, 100) : undefined

  return cleanText
}

interface PositiveProps {
  value: unknown
  max: number
}

const positive = (props: PositiveProps) => {
  const { value, max } = props

  const count = Number(value)

  const isCountInRange = Number.isInteger(count) && count >= 1 && count <= max

  const validCount = isCountInRange ? count : undefined

  return validCount
}

export interface ParseUserSearchProps {
  search: Record<string, unknown>
}

/**
 * Filtry listy kont z adresu strony (?q=…&plan=pro&sort=entries). Nieznane wartości
 * pomijamy, więc link wklejony z błędem otwiera po prostu szerszą listę.
 */
export function parseUserSearch(props: ParseUserSearchProps): AdminUserFilter {
  const { search } = props

  const filter: AdminUserFilter = {
    q: text({ value: search.q }),
    plan: oneOf({
      values: [PlanCode.Free, PlanCode.Pro, PlanCode.Lifetime],
      value: search.plan,
    }),
    status: oneOf({
      values: [
        AccountStatusFilter.Active,
        AccountStatusFilter.Blocked,
        AccountStatusFilter.Demo,
      ],
      value: search.status,
    }),
    payment: oneOf({ values: [PaymentFilter.Problem], value: search.payment }),
    email: oneOf({ values: [EmailFilter.Unverified], value: search.email }),
    twoFactor: oneOf({
      values: [TwoFactorFilter.On, TwoFactorFilter.Off],
      value: search.twoFactor,
    }),
    inactiveDays: positive({ value: search.inactiveDays, max: 3650 }),
    sort: oneOf<AdminUserSort>({
      values: ADMIN_USER_SORTS,
      value: search.sort,
    }),
    dir: oneOf<SortDir>({
      values: [SortDir.Asc, SortDir.Desc],
      value: search.dir,
    }),
    page: positive({ value: search.page, max: 10_000 }),
  }

  return withoutEmpty({ value: filter })
}

export interface ParseActionSearchProps {
  search: Record<string, unknown>
}

/** Filtry dziennika zmian z adresu strony (?action=user.blocked&admin=…). */
export function parseActionSearch(
  props: ParseActionSearchProps,
): AdminActionFilter {
  const { search } = props

  return withoutEmpty({
    value: {
      admin: text({ value: search.admin }),
      target: text({ value: search.target }),
      action: oneOf<AdminActionKind>({
        values: ADMIN_ACTION_KINDS,
        value: search.action,
      }),
      page: positive({ value: search.page, max: 10_000 }),
    },
  })
}

export interface WithoutEmptyProps<TValue extends object> {
  value: TValue
}

/** Obiekt bez pól undefined (czytelny adres i stabilny klucz zapytania). */
export function withoutEmpty<TValue extends object>(
  props: WithoutEmptyProps<TValue>,
): TValue {
  const { value } = props

  return Object.fromEntries(
    Object.entries(value).filter(([, entryValue]) => {
      const hasEntryValueAndIsNotEmpty =
        entryValue !== undefined && entryValue !== ''

      return hasEntryValueAndIsNotEmpty
    }),
  ) as TValue
}

export interface ActiveUserFiltersProps {
  filter: AdminUserFilter
}

/** Ile filtrów (poza wyszukiwaniem, sortowaniem i stroną) zawęża listę. */
export const activeUserFilters = (props: ActiveUserFiltersProps) => {
  const { filter } = props

  return (
    ['plan', 'status', 'payment', 'email', 'twoFactor', 'inactiveDays'] as const
  ).filter((key) => filter[key] !== undefined).length
}

export interface PageCountProps {
  total: number
  pageSize: number
}

/** Liczba stron listy (co najmniej jedna). */
export const pageCount = (props: PageCountProps) => {
  const { total, pageSize } = props

  return Math.max(1, Math.ceil(total / pageSize))
}
