import type { AdminActionKind } from '#/features/admin/domain/admin'
import type { Tx } from '#/server/db/client'
import { adminActions } from '#/server/db/schema'
import type { UserRow } from './accounts.server'

export interface LogProps {
  transaction: Tx
  admin: UserRow
  target: Pick<UserRow, 'id' | 'email'> | null
  action: AdminActionKind
  detail?: string | null
}

/** Wpis w dzienniku zmian; `target` = null przy akcjach na wielu kontach. */
export function log(props: LogProps) {
  const { transaction, admin, target, action, detail = null } = props

  return transaction.insert(adminActions).values({
    adminId: admin.id,
    adminEmail: admin.email,
    targetUserId: target?.id ?? null,
    targetEmail: target?.email ?? null,
    action,
    detail,
  })
}
