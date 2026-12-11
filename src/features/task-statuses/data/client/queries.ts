import { queryOptions } from '@tanstack/react-query'
import { statusesApi } from './api'
import { unwrap } from '#/lib/api-client'
import { taskStatusKeys } from './query-keys'

export const statusesQuery = queryOptions({
  queryKey: taskStatusKeys.all,
  queryFn: () => unwrap({ promise: statusesApi.list() }),
})
