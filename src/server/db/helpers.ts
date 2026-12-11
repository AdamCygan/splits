import type { Tx } from './client'
import type * as schema from './schema'
import { and, eq, sql } from 'drizzle-orm'
import { inScope } from './scope'
import type { Scope } from './scope'

export interface NameKeyProps {
  column: typeof schema.taskTypes.name
}

export const nameKey = ({ column }: NameKeyProps) => sql`lower(${column})`

export interface LowerNameProps {
  value: string
}

export const lowerName = ({ value }: LowerNameProps) =>
  value.trim().toLowerCase()

export interface CountRow {
  n: number
}

export interface CountRowsProps {
  rows: Promise<Array<CountRow>>
}

export const countRows = async ({ rows }: CountRowsProps) =>
  (await rows)[0]?.n ?? 0

export interface ReorderProps {
  transaction: Tx
  table: typeof schema.taskStatuses | typeof schema.quickTemplates
  scope: Scope
  ids: Array<string>
}

export async function reorder({
  transaction,
  table,
  scope,
  ids,
}: ReorderProps) {
  for (const [key, id] of ids.entries()) {
    await transaction
      .update(table)
      .set({ sortOrder: key })
      .where(and(eq(table.id, id), inScope({ table, scope })))
  }
}
