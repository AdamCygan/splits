import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { AdminActionFilter } from '#/features/admin/data/dto'
import { pageCount, withoutEmpty } from '../domain/filters'
import { adminActionsQuery } from '../data/client/queries'
import { useDebouncedFilter } from '#/shared/controllers/use-debounced-filter'

export interface LogPageOptions {
  /** Filtry z adresu strony. */
  filter: AdminActionFilter
  onFilter: (next: AdminActionFilter) => void
}

const TYPE_DELAY = 300

export interface UpdateProps {
  patch: Partial<AdminActionFilter>
}

/** ViewModel dziennika zmian: filtry (admin, konto, działanie) w adresie i stronicowanie. */
export function useLogPageViewModel(props: LogPageOptions) {
  const { filter, onFilter } = props

  const actions = useQuery(adminActionsQuery({ filter }))
  const [admin, setAdmin] = useState(filter.admin ?? '')
  const [target, setTarget] = useState(filter.target ?? '')

  const update = (props: UpdateProps) => {
    const { patch } = props

    return onFilter(
      withoutEmpty({ value: { ...filter, ...patch, page: patch.page } }),
    )
  }

  // Pola tekstowe trafiają do adresu chwilę po ostatnim wciśnięciu klawisza.
  const typed = {
    admin: admin.trim() || undefined,
    target: target.trim() || undefined,
  }
  const unchanged =
    typed.admin === filter.admin && typed.target === filter.target

  const apply = unchanged ? null : () => update({ patch: typed })

  useDebouncedFilter({
    apply,
    delay: TYPE_DELAY,
    dependencies: [admin, target, filter.admin, filter.target],
  })

  const items = actions.data?.items ?? []
  const total = actions.data?.total ?? 0
  const pageValue = filter.page ?? 1
  const pages = actions.data
    ? pageCount({
        total: actions.data.total,
        pageSize: actions.data.pageSize,
      })
    : 1
  const setAction = (action: AdminActionFilter['action']) =>
    update({ patch: { action } })
  const setPage = (page: number) => update({ patch: { page } })

  return {
    filter,
    admin,
    target,
    items,
    pending: actions.isPending,
    total,
    page: pageValue,
    pages,
    setAdmin,
    setTarget,
    setAction,
    setPage,
  }
}

export type LogPageViewModel = ReturnType<typeof useLogPageViewModel>
