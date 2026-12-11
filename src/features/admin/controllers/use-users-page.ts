import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { adminApi } from '../data/client/api'
import type { AdminUserFilter } from '#/features/admin/data/dto'
import {
  adminUsersCsv,
  nextAdminSort,
  AdminUserSort,
} from '#/features/admin/domain/admin'
import { useCurrentUser } from '#/features/auth/data/client/session'
import { useFormat, useMessages } from '#/i18n/context'
import { adminMessages } from '#/i18n/messages/admin'
import { downloadFile } from '#/lib/download'
import { useErrorText } from '#/lib/use-error-text'
import { activeUserFilters, pageCount, withoutEmpty } from '../domain/filters'
import { adminStatsQuery, adminUsersQuery } from '../data/client/queries'
import { useDebouncedFilter } from '#/shared/controllers/use-debounced-filter'
import { SortDir } from '#/shared/domain/sort'

export interface UsersPageOptions {
  /** Filtry z adresu strony (link do listy można komuś wysłać). */
  filter: AdminUserFilter
  onFilter: (next: AdminUserFilter) => void
}

/** Po tylu milisekundach bez pisania wyszukiwanie trafia do adresu i zapytania. */
const SEARCH_DELAY = 300

/**
 * ViewModel listy kont: liczby, filtry i sortowanie w adresie strony, stronicowanie
 * i eksport CSV (z serwera całość z filtrami, CSV składany w przeglądarce).
 */
export function useUsersPageViewModel(props: UsersPageOptions) {
  const { filter, onFilter } = props

  const messages = useMessages({ dictionary: adminMessages })
  const format = useFormat()
  const errorText = useErrorText()
  const me = useCurrentUser()
  const [search, setSearch] = useState(filter.q ?? '')
  const [exporting, setExporting] = useState(false)
  const stats = useQuery(adminStatsQuery)
  const users = useQuery(adminUsersQuery({ filter }))

  // Zmiana filtra (poza stroną) wraca na pierwszą stronę.
  const update = (patch: Partial<AdminUserFilter>) =>
    onFilter(withoutEmpty({ value: { ...filter, ...patch, page: patch.page } }))

  const query = search.trim() || undefined

  const isQueryApplied = query === filter.q

  const apply = isQueryApplied ? null : () => update({ q: query })

  useDebouncedFilter({
    apply,
    delay: SEARCH_DELAY,
    dependencies: [search, filter.q],
  })

  const sort = {
    sort: filter.sort ?? AdminUserSort.Created,
    dir: filter.dir ?? SortDir.Desc,
  }

  const usersValue = users.data?.items ?? []
  const total = users.data?.total ?? 0
  const pageValue = filter.page ?? 1
  const pages = users.data
    ? pageCount({ total: users.data.total, pageSize: users.data.pageSize })
    : 1
  const activeFilters = activeUserFilters({ filter })
  const setPage = (page: number) => update({ page })
  const toggleSort = (column: AdminUserSort) =>
    update(nextAdminSort({ current: sort, sort: column }))

  const clearFilters = () => {
    setSearch('')
    onFilter(withoutEmpty({ value: { sort: filter.sort, dir: filter.dir } }))
  }

  const exportCsv = async () => {
    setExporting(true)
    const result = await adminApi.exportUsers(filter)

    setExporting(false)

    if (!result.ok) {
      toast.error(errorText(result.error))

      return
    }

    downloadFile({
      name: `timeblame-users-${new Date().toISOString().slice(0, 10)}.csv`,
      parts: ['﻿', adminUsersCsv({ rows: result.value })],
      type: 'text/csv;charset=utf-8',
    })
    toast.success(format.plural(messages.filters.exported, result.value.length))
  }

  return {
    meId: me?.id,
    filter,
    search,
    stats: stats.data,
    statsPending: stats.isPending,
    users: usersValue,
    usersPending: users.isPending,
    usersFetching: users.isFetching,
    total,
    page: pageValue,
    pages,
    sort,
    activeFilters,
    exporting,
    // akcje
    setSearch,
    setFilter: update,
    setPage,
    toggleSort,
    clearFilters,
    exportCsv,
  }
}

export type UsersPageViewModel = ReturnType<typeof useUsersPageViewModel>
