import { serverEnv } from '../env'
import { ApiError } from './errors'
import { ErrorCode } from '#/shared/domain/error-code'
import { ErrorReason } from '#/shared/domain/error-reason'

/**
 * Prosty limit prób w pamięci procesu (jedna maszyna). Chroni logowanie, rejestrację
 * i reset hasła przed zgadywaniem; przy kilku maszynach przenieś to do Redisa albo bazy.
 */
const hits = new Map<string, Array<number>>()

export interface RateLimitProps {
  key: string
  max: number
  windowMs: number
}

export function rateLimit(props: RateLimitProps) {
  const { key, max, windowMs } = props

  if (!serverEnv.rateLimits) {
    return
  }

  const now = Date.now()
  const recent = (hits.get(key) ?? []).filter(
    (timestamp) => now - timestamp < windowMs,
  )
  const isOverLimit = recent.length >= max
  if (isOverLimit) {
    throw new ApiError(ErrorReason.AuthTooManyAttempts, ErrorCode.RateLimited)
  }

  recent.push(now)
  hits.set(key, recent)
  const isStoreFull = hits.size > 10_000
  if (isStoreFull) {
    for (const [entryKey, list] of hits) {
      const isExpired = list.every((timestamp) => now - timestamp >= windowMs)
      if (isExpired) {
        hits.delete(entryKey)
      }
    }
  }
}

export interface ResetRateLimitProps {
  key: string
}

export function resetRateLimit(props: ResetRateLimitProps) {
  const { key } = props

  hits.delete(key)
}
