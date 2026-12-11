import { queryOptions } from '@tanstack/react-query'
import { unwrap } from '#/lib/api-client'
import { appApi } from '#/features/app/data/client/api'
import { workspacesApi } from './api'
import { workspaceKeys } from './query-keys'

/** Przestrzenie konta, bieżąca i preferencje (zwykle już z /bootstrap). */
export const workspacesQuery = queryOptions({
  queryKey: workspaceKeys.state,
  queryFn: () => unwrap({ promise: workspacesApi.state() }),
  staleTime: 60_000,
})

/** Timer działający w innej przestrzeni niż bieżąca (null = brak). */
export const runningElsewhereQuery = queryOptions({
  queryKey: workspaceKeys.elsewhere,
  queryFn: async () =>
    (await unwrap({ promise: appApi.bootstrap() })).runningElsewhere,
  staleTime: Infinity,
})
