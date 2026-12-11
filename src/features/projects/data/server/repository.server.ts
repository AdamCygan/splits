import { inScope, owner } from '#/server/db/scope'
import type { Scope } from '#/server/db/scope'
import { assertFreeSlot } from '#/features/billing/data/server/limits.server'
import { FREE_LIMITS } from '#/features/billing/domain/plans'
import { database } from '#/server/db/client'
import type { Tx } from '#/server/db/client'
import { countRows, lowerName } from '#/server/db/helpers'
import * as schema from '#/server/db/schema'
import { conflict, notFound } from '#/server/http/errors'
import { and, asc, eq, isNull, ne, sql } from 'drizzle-orm'
import type { ProjectInput } from '../dto'
import { toProject } from './mappers.server'
import { ErrorReason } from '#/shared/domain/error-reason'

export interface OwnProjectProps {
  transaction: Tx
  scope: Scope
  id: string
}

export async function ownProject(props: OwnProjectProps) {
  const { transaction, scope, id } = props

  const [row] = await transaction
    .select({ id: schema.projects.id })
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.id, id),
        inScope({ table: schema.projects, scope }),
      ),
    )

  return row
}

export interface ActiveProjectsProps {
  transaction: Tx
  scope: Scope
}

export const activeProjects = (props: ActiveProjectsProps) => {
  const { transaction, scope } = props

  return countRows({
    rows: transaction
      .select({ n: sql<number>`count(*)::int` })
      .from(schema.projects)
      .where(
        and(
          inScope({ table: schema.projects, scope }),
          isNull(schema.projects.archivedAt),
        ),
      ),
  })
}

interface ProjectIdentity {
  name: string
  key: string | null
}

export interface AssertProjectUniqueProps {
  transaction: Tx
  scope: Scope
  input: ProjectIdentity
  exceptId?: string
}

export async function assertProjectUnique(props: AssertProjectUniqueProps) {
  const { transaction, scope, input, exceptId } = props

  const exceptIdFilter = exceptId ? ne(schema.projects.id, exceptId) : undefined

  const others = await transaction
    .select()
    .from(schema.projects)
    .where(and(inScope({ table: schema.projects, scope }), exceptIdFilter))
  const isNameTaken = others.some(
    (other) =>
      lowerName({ value: other.name }) === lowerName({ value: input.name }),
  )
  if (isNameTaken) {
    throw conflict({ reason: ErrorReason.NameTaken, field: 'name' })
  }

  const isKeyTaken =
    input.key && others.some((other) => other.key === input.key)
  if (isKeyTaken) {
    throw conflict({ reason: ErrorReason.KeyTaken, field: 'key' })
  }
}

interface FreeProjectSlotProps {
  transaction: Tx
  scope: Scope
}

const freeProjectSlot = (props: FreeProjectSlotProps) => {
  const { transaction, scope } = props

  return assertFreeSlot({
    userId: scope.userId,
    count: () => activeProjects({ transaction, scope }),
    limit: FREE_LIMITS.projects,
    code: ErrorReason.PlanLimitProjects,
  })
}

export interface ListProjectsProps {
  scope: Scope
}

/** Projekty konta, alfabetycznie. */
export async function listProjects(props: ListProjectsProps) {
  const { scope } = props

  const rows = await database
    .select()
    .from(schema.projects)
    .where(inScope({ table: schema.projects, scope }))
    .orderBy(asc(schema.projects.name))

  return rows.map(toProject)
}

export interface CreateProjectProps {
  scope: Scope
  input: ProjectInput
}

/** Nowy projekt (unikalna nazwa i klucz, limit planu Free). */
export async function createProject(props: CreateProjectProps) {
  const { scope, input } = props

  const row = await database.transaction(async (transaction) => {
    await freeProjectSlot({ transaction, scope })
    await assertProjectUnique({ transaction, scope, input })
    const [created] = await transaction
      .insert(schema.projects)
      .values({ ...input, ...owner({ scope }) })
      .returning()

    return created!
  })

  return toProject(row)
}

export interface UpdateProjectProps {
  scope: Scope
  id: string
  input: ProjectInput
}

export async function updateProject(props: UpdateProjectProps) {
  const { scope, id, input } = props

  const row = await database.transaction(async (transaction) => {
    const isForeignProject = !(await ownProject({ transaction, scope, id }))
    if (isForeignProject) {
      throw notFound()
    }

    await assertProjectUnique({ transaction, scope, input, exceptId: id })
    const [updated] = await transaction
      .update(schema.projects)
      .set(input)
      .where(eq(schema.projects.id, id))
      .returning()

    return updated!
  })

  return toProject(row)
}

export interface SetProjectArchivedProps {
  scope: Scope
  id: string
  archived: boolean
}

/** Archiwizacja albo przywrócenie; przywrócenie liczy się do limitu planu Free. */
export async function setProjectArchived(props: SetProjectArchivedProps) {
  const { scope, id, archived } = props

  const mine = and(
    eq(schema.projects.id, id),
    inScope({ table: schema.projects, scope }),
  )
  const row = await database.transaction(async (transaction) => {
    const [project] = await transaction
      .select({ archivedAt: schema.projects.archivedAt })
      .from(schema.projects)
      .where(mine)
    if (!project) {
      throw notFound()
    }

    const isRestoring = !archived && project.archivedAt
    if (isRestoring) {
      await freeProjectSlot({ transaction, scope })
    }

    const archivedAt = archived ? new Date() : null

    const [updated] = await transaction
      .update(schema.projects)
      .set({ archivedAt })
      .where(mine)
      .returning()

    return updated!
  })

  return toProject(row)
}
