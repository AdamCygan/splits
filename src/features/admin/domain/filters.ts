import {
  ADMIN_ACTION_KINDS,
  ADMIN_USER_SORTS,
} from '#/features/admin/domain/admin'
import type {
  AdminActionKind,
  AdminUserSort,
  SortDir,
} from '#/features/admin/domain/admin'
import type {
  AdminActionFilter,
  AdminUserFilter,
} from '#/features/admin/data/dto'
import type { PlanCode } from '#/features/auth/data/dto'

export const PLANS: ReadonlyArray<PlanCode> = ['free', 'pro', 'lifetime']

interface OneOfProps<TValue extends string> {
  values: ReadonlyArray<TValue>
  value: unknown
}

const oneOf = <TValue extends string>({
  values,
  value,
}: OneOfProps<TValue>): TValue | undefined =>
  values.includes(value as TValue) ? (value as TValue) : undefined

interface TextProps {
  value: unknown
}

const text = ({ value }: TextProps) =>
  typeof value === 'string' && value.trim()
    ? value.trim().slice(0, 100)
    : undefined

interface PositiveProps {
  value: unknown
  max: number
}

const positive = ({ value, max }: PositiveProps) => {
  const count = Number(value)

  return Number.isInteger(count) && count >= 1 && count <= max
    ? count
    : undefined
}

export interface ParseUserSearchProps {
  search: Record<string, unknown>
}

/**
 * Filtry listy kont z adresu strony (?q=…&plan=pro&sort=entries). Nieznane wartości
 * pomijamy, więc link wklejony z błędem otwiera po prostu szerszą listę.
 */
export function parseUserSearch({
  search,
}: ParseUserSearchProps): AdminUserFilter {
  const filter: AdminUserFilter = {
    q: text({ value: search.q }),
    plan: oneOf({ values: ['free', 'pro', 'lifetime'], value: search.plan }),
    status: oneOf({
      values: ['active', 'blocked', 'demo'],
      value: search.status,
    }),
    payment: oneOf({ values: ['problem'], value: search.payment }),
    email: oneOf({ values: ['unverified'], value: search.email }),
    twoFactor: oneOf({ values: ['on', 'off'], value: search.twoFactor }),
    inactiveDays: positive({ value: search.inactiveDays, max: 3650 }),
    sort: oneOf<AdminUserSort>({
      values: ADMIN_USER_SORTS,
      value: search.sort,
    }),
    dir: oneOf<SortDir>({ values: ['asc', 'desc'], value: search.dir }),
    page: positive({ value: search.page, max: 10_000 }),
  }

  return withoutEmpty({ value: filter })
}

export interface ParseActionSearchProps {
  search: Record<string, unknown>
}

/** Filtry dziennika zmian z adresu strony (?action=user.blocked&admin=…). */
export function parseActionSearch({
  search,
}: ParseActionSearchProps): AdminActionFilter {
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
export function withoutEmpty<TValue extends object>({
  value,
}: WithoutEmptyProps<TValue>): TValue {
  return Object.fromEntries(
    Object.entries(value).filter(
      ([, entryValue]) => entryValue !== undefined && entryValue !== '',
    ),
  ) as TValue
}

export interface ActiveUserFiltersProps {
  filter: AdminUserFilter
}

/** Ile filtrów (poza wyszukiwaniem, sortowaniem i stroną) zawęża listę. */
export const activeUserFilters = ({ filter }: ActiveUserFiltersProps) =>
  (
    ['plan', 'status', 'payment', 'email', 'twoFactor', 'inactiveDays'] as const
  ).filter((key) => filter[key] !== undefined).length

export interface PageCountProps {
  total: number
  pageSize: number
}

/** Liczba stron listy (co najmniej jedna). */
export const pageCount = ({ total, pageSize }: PageCountProps) =>
  Math.max(1, Math.ceil(total / pageSize))
