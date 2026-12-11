import { hasProAccess } from '#/features/billing/domain/plans'
import { currentUser } from '#/features/account/data/repository.server'
import { ApiError } from '#/server/http/errors'
import { ErrorCode } from '#/shared/domain/error-code'

/** Kod błędu przy przekroczeniu limitu planu Free (klucz w słowniku błędów). */
export enum FreeLimitCode {
  Projects = 'plan.limit_projects',
  Templates = 'plan.limit_templates',
  Statuses = 'plan.limit_statuses',
}

export interface AssertFreeSlotProps {
  userId: string
  count: () => Promise<number>
  limit: number
  code: FreeLimitCode
}

/**
 * Limit planu Free na liczbę elementów (projekty, szablony, statusy). Liczy się stan przed
 * dodaniem albo przywróceniem z archiwum; Pro i administrator nie mają limitu.
 */
export async function assertFreeSlot(props: AssertFreeSlotProps) {
  const { userId, count, limit, code } = props

  const user = await currentUser({ userId })
  const isOverFreeLimit = !hasProAccess({ user }) && (await count()) >= limit
  if (isOverFreeLimit) {
    throw new ApiError(code, ErrorCode.Forbidden)
  }
}
