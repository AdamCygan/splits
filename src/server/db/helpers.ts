import type { Tx } from './client'
import type * as schema from './schema'
import { and, eq, sql } from 'drizzle-orm'
import { inScope } from './scope'
import type { Scope } from './scope'

export interface NameKeyProps {
  column: typeof schema.taskTypes.name
}

export const nameKey = (props: NameKeyProps) => {
  const { column } = props

  return sql`lower(${column})`
}

export interface LowerNameProps {
  value: string
}

export const lowerName = (props: LowerNameProps) => {
  const { value } = props

  return value.trim().toLowerCase()
}

export interface CountRow {
  n: number
}

export interface CountRowsProps {
  rows: Promise<Array<CountRow>>
}

export const countRows = async (props: CountRowsProps) => {
  const { rows } = props

  return (await rows)[0]?.n ?? 0
}

export interface ReorderProps {
  transaction: Tx
  table: typeof schema.taskStatuses | typeof schema.quickTemplates
  scope: Scope
  ids: Array<string>
}

export async function reorder(props: ReorderProps) {
  const { transaction, table, scope, ids } = props

  for (const [key, id] of ids.entries()) {
    await transaction
      .update(table)
      .set({ sortOrder: key })
      .where(and(eq(table.id, id), inScope({ table, scope })))
  }
}
