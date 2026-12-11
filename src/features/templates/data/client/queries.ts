import { queryOptions } from '@tanstack/react-query'
import { templatesApi } from './api'
import { unwrap } from '#/lib/api-client'
import { templateKeys } from './query-keys'

export const templatesQuery = queryOptions({
  queryKey: templateKeys.all,
  queryFn: () => unwrap({ promise: templatesApi.list() }),
})
