import { queryOptions } from '@tanstack/react-query'
import { projectsApi } from './api'
import { unwrap } from '#/lib/api-client'
import { projectKeys } from './query-keys'

export const projectsQuery = queryOptions({
  queryKey: projectKeys.all,
  queryFn: () => unwrap({ promise: projectsApi.list() }),
})
