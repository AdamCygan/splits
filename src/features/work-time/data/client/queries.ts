import { queryOptions } from '@tanstack/react-query'
import { unwrap } from '#/lib/api-client'
import { workSessionsApi } from './api'
import { workSessionKeys } from './query-keys'

export interface WorkSessionsQueryProps {
  date: string
}

export const workSessionsQuery = (props: WorkSessionsQueryProps) => {
  const { date } = props

  return queryOptions({
    queryKey: workSessionKeys.day(date),
    queryFn: () => unwrap({ promise: workSessionsApi.list(date) }),
  })
}

export const runningWorkSessionQuery = queryOptions({
  queryKey: workSessionKeys.running,
  queryFn: () => unwrap({ promise: workSessionsApi.running() }),
})
