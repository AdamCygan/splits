import { queryOptions } from '@tanstack/react-query'
import { spScaleApi } from './api'
import { unwrap } from '#/lib/api-client'
import { storyPointKeys } from './query-keys'

export const scaleQuery = queryOptions({
  queryKey: storyPointKeys.scale,
  queryFn: () => unwrap({ promise: spScaleApi.get() }),
})
