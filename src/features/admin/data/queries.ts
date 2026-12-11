import { keepPreviousData, queryOptions } from '@tanstack/react-query'
import { adminApi } from './api'
import type {
  AdminActionFilter,
  AdminUserFilter,
} from '#/features/admin/data/dto'
import { unwrap } from '#/lib/api-client'

export const adminKeys = {
  all: ['admin'] as const,
  stats: ['admin', 'stats'] as const,
  users: (filter: AdminUserFilter) => ['admin', 'users', filter] as const,
  user: (id: string) => ['admin', 'user', id] as const,
  invoices: (id: string) => ['admin', 'invoices', id] as const,
  actions: (filter: AdminActionFilter) => ['admin', 'actions', filter] as const,
}

export const adminStatsQuery = queryOptions({
  queryKey: adminKeys.stats,
  queryFn: () => unwrap({ promise: adminApi.stats() }),
  // Brak dostępu (np. wymagane 2FA) nie jest chwilowym błędem: bez ponawiania.
  retry: false,
})

export interface AdminUsersQueryProps {
  filter: AdminUserFilter
}

export const adminUsersQuery = (props: AdminUsersQueryProps) => {
  const { filter } = props

  return queryOptions({
    queryKey: adminKeys.users(filter),
    queryFn: () => unwrap({ promise: adminApi.users(filter) }),
    placeholderData: keepPreviousData,
  })
}

export interface AdminUserQueryProps {
  id: string
}

export const adminUserQuery = (props: AdminUserQueryProps) => {
  const { id } = props

  return queryOptions({
    queryKey: adminKeys.user(id),
    queryFn: () => unwrap({ promise: adminApi.user(id) }),
    retry: false,
  })
}

export interface AdminInvoicesQueryProps {
  id: string
}

export const adminInvoicesQuery = (props: AdminInvoicesQueryProps) => {
  const { id } = props

  return queryOptions({
    queryKey: adminKeys.invoices(id),
    queryFn: () => unwrap({ promise: adminApi.invoices(id) }),
  })
}

export interface AdminActionsQueryProps {
  filter: AdminActionFilter
}

export const adminActionsQuery = (props: AdminActionsQueryProps) => {
  const { filter } = props

  return queryOptions({
    queryKey: adminKeys.actions(filter),
    queryFn: () => unwrap({ promise: adminApi.actions(filter) }),
    placeholderData: keepPreviousData,
  })
}
