import { queryOptions } from '@tanstack/react-query'
import { sprintsApi } from './api'
import { unwrap } from '#/lib/api-client'
import { sprintKeys } from './query-keys'

export const cadenceQuery = queryOptions({
  queryKey: sprintKeys.cadence,
  queryFn: () => unwrap({ promise: sprintsApi.getCadence() }),
})

export const sprintsQuery = queryOptions({
  queryKey: sprintKeys.all,
  queryFn: () => unwrap({ promise: sprintsApi.list() }),
})
