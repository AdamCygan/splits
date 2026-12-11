import { queryOptions } from '@tanstack/react-query'
import { tagsApi } from './api'
import { unwrap } from '#/lib/api-client'
import { tagKeys } from './query-keys'

export const tagsQuery = queryOptions({
  queryKey: tagKeys.all,
  queryFn: () => unwrap({ promise: tagsApi.list() }),
})
