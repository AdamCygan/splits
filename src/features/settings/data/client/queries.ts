import { settingsApi } from './api'
import { queryOptions } from '@tanstack/react-query'
import { unwrap } from '#/lib/api-client'
import { settingsKeys } from './query-keys'

export const settingsQuery = queryOptions({
  queryKey: settingsKeys.all,
  queryFn: () => unwrap({ promise: settingsApi.get() }),
})
