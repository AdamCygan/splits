import { queryOptions } from '@tanstack/react-query'
import { breaksApi } from './api'
import { unwrap } from '#/lib/api-client'
import { breakKeys } from './query-keys'

export interface BreaksQueryProps {
  date: string
}

export const breaksQuery = (props: BreaksQueryProps) => {
  const { date } = props

  return queryOptions({
    queryKey: breakKeys.day(date),
    queryFn: () => unwrap({ promise: breaksApi.list(date) }),
  })
}

export const runningBreakQuery = queryOptions({
  queryKey: breakKeys.running,
  queryFn: () => unwrap({ promise: breaksApi.running() }),
})
