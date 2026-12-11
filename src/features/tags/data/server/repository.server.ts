import { inScope, owner } from '#/server/db/scope'
import type { Scope } from '#/server/db/scope'
import { and, asc, eq } from 'drizzle-orm'
import { database } from '#/server/db/client'
import * as schema from '#/server/db/schema'
import { notFound } from '#/server/http/errors'
import type { TagInput } from '../dto'
import { toTag } from './mappers.server'

interface OwnTagProps {
  scope: Scope
  id: string
}

const ownTag = (props: OwnTagProps) => {
  const { scope, id } = props

  return and(eq(schema.tags.id, id), inScope({ table: schema.tags, scope }))
}

export interface ListTagsProps {
  scope: Scope
}

/** Tagi konta, alfabetycznie. */
export async function listTags(props: ListTagsProps) {
  const { scope } = props

  const rows = await database
    .select()
    .from(schema.tags)
    .where(inScope({ table: schema.tags, scope }))
    .orderBy(asc(schema.tags.name))

  return rows.map(toTag)
}

export interface CreateTagProps {
  scope: Scope
  input: TagInput
}

export async function createTag(props: CreateTagProps) {
  const { scope, input } = props

  const [created] = await database
    .insert(schema.tags)
    .values({ ...input, ...owner({ scope }) })
    .returning()

  return toTag(created!)
}

export interface UpdateTagProps {
  scope: Scope
  id: string
  input: TagInput
}

export async function updateTag(props: UpdateTagProps) {
  const { scope, id, input } = props

  const [row] = await database
    .update(schema.tags)
    .set(input)
    .where(ownTag({ scope, id }))
    .returning()
  if (!row) {
    throw notFound()
  }

  return toTag(row)
}

export interface RemoveTagProps {
  scope: Scope
  id: string
}

export async function removeTag(props: RemoveTagProps) {
  const { scope, id } = props

  await database.delete(schema.tags).where(ownTag({ scope, id }))
}
