import { queryOptions } from '@tanstack/react-query'
import { daysOffApi } from './api'
import { unwrap } from '#/lib/api-client'
import { dayOffKeys } from './query-keys'

export interface DaysOffQueryProps {
  from: string
  to: string
}

/** Dni wolne w zakresie dat (urlop, L4, święta). */
export const daysOffQuery = (props: DaysOffQueryProps) => {
  const { from, to } = props

  return queryOptions({
    queryKey: dayOffKeys.range(from, to),
    queryFn: () => unwrap({ promise: daysOffApi.list(from, to) }),
  })
}
