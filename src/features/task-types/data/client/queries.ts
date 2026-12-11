import { queryOptions } from '@tanstack/react-query'
import { taskTypesApi } from './api'
import { unwrap } from '#/lib/api-client'
import { taskTypeKeys } from './query-keys'

export const taskTypesQuery = queryOptions({
  queryKey: taskTypeKeys.all,
  queryFn: () => unwrap({ promise: taskTypesApi.list() }),
})
