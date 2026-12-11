import { queryOptions } from '@tanstack/react-query'
import { accountApi } from './api'
import { unwrap } from '#/lib/api-client'
import { accountKeys } from './query-keys'

export const meQuery = queryOptions({
  queryKey: accountKeys.me,
  queryFn: () => unwrap({ promise: accountApi.me() }),
})

export const securityQuery = queryOptions({
  queryKey: accountKeys.security,
  queryFn: () => unwrap({ promise: accountApi.security() }),
})

export const sessionsQuery = queryOptions({
  queryKey: accountKeys.sessions,
  queryFn: () => unwrap({ promise: accountApi.sessions() }),
})
