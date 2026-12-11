import { queryOptions } from '@tanstack/react-query'
import { daysOffApi } from '#/features/days-off/data/api'
import { unwrap } from '#/lib/api-client'
import { keys } from '#/shared/data/query-keys'

export interface DaysOffQueryProps {
  from: string
  to: string
}

/** Dni wolne w zakresie dat (urlop, L4, święta). */
export const daysOffQuery = (props: DaysOffQueryProps) => {
  const { from, to } = props

  return queryOptions({
    queryKey: [...keys.daysOff, from, to],
    queryFn: () => unwrap({ promise: daysOffApi.list(from, to) }),
  })
}
