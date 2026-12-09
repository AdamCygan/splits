import { and, eq } from 'drizzle-orm'
import type { AnyPgColumn } from 'drizzle-orm/pg-core'

/**
 * Zakres danych żądania: konto i bieżąca przestrzeń. Przestrzeń jest sprawdzona w middleware
 * (należy do konta), a zapytania i tak filtrują po obu kolumnach.
 */
export interface Scope {
  readonly userId: string
  readonly workspaceId: string
}

interface Scoped {
  userId: AnyPgColumn
  workspaceId: AnyPgColumn
}

export interface InScopeProps {
  table: Scoped
  scope: Scope
}

/** Warunek: wiersz należy do konta i do bieżącej przestrzeni. */
export const inScope = ({ table, scope }: InScopeProps) =>
  and(eq(table.userId, scope.userId), eq(table.workspaceId, scope.workspaceId))!

export interface OwnerProps {
  scope: Scope
}

/** Kolumny właściciela dla nowego wiersza. */
export const owner = ({ scope }: OwnerProps) => ({
  userId: scope.userId,
  workspaceId: scope.workspaceId,
})
