import { and, eq, isNull, ne, sql } from 'drizzle-orm'
import type { Context } from 'hono'
import { isApplyTarget } from '#/features/workspaces/domain/workspaces'
import type { ApplyTarget } from '#/features/workspaces/domain/workspaces'
import { database } from '#/server/db/client'
import type { Tx } from '#/server/db/client'
import { lowerName } from '#/server/db/helpers'
import * as schema from '#/server/db/schema'
import { inScope, owner } from '#/server/db/scope'
import type { Scope } from '#/server/db/scope'
import type { AppEnv } from '#/server/http/context'
import { ApiError } from '#/server/http/errors'
import { isServerSide } from '#/shared/domain/error-code'
import { taskTypeMap } from './copy.server'
import { applyTargets } from './repository.server'
import { ApplyPreference } from '#/shared/domain/apply'

interface ErrorWithCode {
  code?: string
}

interface RowId {
  id: string
}

export interface ApplyOfProps {
  context: Context<AppEnv>
}

/**
 * „Zastosuj we wszystkich przestrzeniach”: zmiana w bieżącej przestrzeni trafia też do
 * odpowiedników w pozostałych. Odpowiednik to element z tym samym sync_id, a gdy go nie ma,
 * z tą samą nazwą (sprint: te same daty) sprzed zmiany; brakujący powstaje jako kopia.
 * Każda przestrzeń jest zapisywana osobno: gdy w którejś zmiana łamie jej reguły (np. nazwa
 * zajęta przez inny element), ta przestrzeń zostaje bez zmian, a reszta dostaje zmianę.
 */

/** ?apply=all|this z adresu żądania (brak = tylko bieżąca przestrzeń). */
export function applyOf(props: ApplyOfProps): ApplyTarget | undefined {
  const { context } = props

  const value = context.req.query('apply')

  const isApplyTargetValue = isApplyTarget(value)

  const apply = isApplyTargetValue ? value : undefined

  return apply
}

export interface InTargetsProps<T> {
  scope: Scope
  apply: ApplyTarget | undefined
  operation: (target: Scope) => Promise<T>
}

/** Wykonuje `op` w każdej docelowej przestrzeni (bieżąca pierwsza, jej wynik wraca). */
export async function inTargets<T>(props: InTargetsProps<T>) {
  const { scope, apply, operation } = props

  const targets = await applyTargets({
    transaction: database,
    scope,
    applyTo: apply,
  })
  const result = await operation(targets[0]!)

  for (const target of targets.slice(1)) {
    await bestEffort({ operation: () => operation(target) })
  }

  return result
}

interface BestEffortProps {
  operation: () => Promise<unknown>
}

/** Zapis w innej przestrzeni: błąd reguł (konflikt, walidacja) pomija tylko tę przestrzeń. */
async function bestEffort(props: BestEffortProps) {
  const { operation } = props

  try {
    await operation()
  } catch (error) {
    const isUnexpected = !isRuleError({ error })
    if (isUnexpected) {
      throw error
    }
  }
}

interface IsRuleErrorProps {
  error: unknown
}

const isRuleError = (props: IsRuleErrorProps) => {
  const { error } = props

  const isBrokenRule = error instanceof ApiError && !isServerSide(error.code)
  const postgresCode = (error as ErrorWithCode).code

  return isBrokenRule || postgresCode === '23505' || postgresCode === '23514'
}

/** Rodzaj elementu kopiowanego między przestrzeniami (klucz rejestrów odczytu i zapisu). */
export enum MirrorKind {
  WorkTypes = 'workTypes',
  Statuses = 'statuses',
  Tags = 'tags',
  Sprints = 'sprints',
}

/** Jak element wyglądał przed zmianą (do odszukania odpowiedników bez wspólnego sync_id). */
export interface Snapshot {
  syncId: string
  name: string | null
  startsOn: string | null
  endsOn: string | null
}

export interface SnapshotProps {
  kind: MirrorKind
  scope: Scope
  id: string
}

export async function snapshot(props: SnapshotProps): Promise<Snapshot | null> {
  const { kind, scope, id } = props

  const row = await sourceRow({ transaction: database, kind, scope, id })
  if (!row) {
    return null
  }

  const hasName = 'name' in row

  const name = hasName ? row.name : null
  const hasStartsOn = 'startsOn' in row

  const startsOn = hasStartsOn ? row.startsOn : null
  const hasEndsOn = 'endsOn' in row

  const endsOn = hasEndsOn ? row.endsOn : null

  return {
    syncId: row.syncId,
    name,
    startsOn,
    endsOn,
  }
}

type MirrorSource =
  | typeof schema.taskTypes.$inferSelect
  | typeof schema.taskStatuses.$inferSelect
  | typeof schema.tags.$inferSelect
  | typeof schema.sprints.$inferSelect

interface SourceRowProps {
  transaction: Tx
  kind: MirrorKind
  scope: Scope
  id: string
}

type SourceRowReader = (
  props: Omit<SourceRowProps, 'kind'>,
) => Promise<MirrorSource | null>

interface OneProps<TRow> {
  rows: Promise<Array<TRow>>
}

const one = <TRow>(props: OneProps<TRow>) => {
  const { rows } = props

  return rows.then((resultRows) => resultRows[0] ?? null)
}

/** Rejestr: rodzaj elementu → odczyt jego wiersza w przestrzeni źródłowej. */
const sourceRowReaders: Record<MirrorKind, SourceRowReader> = {
  [MirrorKind.WorkTypes]: ({ transaction, scope, id }) =>
    one({
      rows: transaction
        .select()
        .from(schema.taskTypes)
        .where(
          and(
            eq(schema.taskTypes.id, id),
            inScope({ table: schema.taskTypes, scope }),
          ),
        ),
    }),
  [MirrorKind.Statuses]: ({ transaction, scope, id }) =>
    one({
      rows: transaction
        .select()
        .from(schema.taskStatuses)
        .where(
          and(
            eq(schema.taskStatuses.id, id),
            inScope({ table: schema.taskStatuses, scope }),
          ),
        ),
    }),
  [MirrorKind.Tags]: ({ transaction, scope, id }) =>
    one({
      rows: transaction
        .select()
        .from(schema.tags)
        .where(
          and(eq(schema.tags.id, id), inScope({ table: schema.tags, scope })),
        ),
    }),
  [MirrorKind.Sprints]: ({ transaction, scope, id }) =>
    one({
      rows: transaction
        .select()
        .from(schema.sprints)
        .where(
          and(
            eq(schema.sprints.id, id),
            inScope({ table: schema.sprints, scope }),
          ),
        ),
    }),
}

function sourceRow(props: SourceRowProps) {
  const { transaction, kind, scope, id } = props

  return sourceRowReaders[kind]({ transaction, scope, id })
}

export interface MirroredProps<T> {
  scope: Scope
  apply: ApplyTarget | undefined
  kind: MirrorKind
  id: string | null
  operation: () => Promise<T>
  idOf?: (result: T) => string
}

/**
 * Zmiana albo nowy element: po zapisie w bieżącej przestrzeni (`op`) kopiuje jego stan do
 * pozostałych. `idOf` wskazuje element w wyniku (nowy element nie ma id przed zapisem).
 */
export async function mirrored<T>(props: MirroredProps<T>) {
  const { scope, apply, kind, id, operation, idOf = () => id! } = props

  const isSingleWorkspace = apply !== ApplyPreference.All
  if (isSingleWorkspace) {
    return operation()
  }

  const before = id ? await snapshot({ kind, scope, id }) : null
  const result = await operation()
  const targets = (
    await applyTargets({
      transaction: database,
      scope,
      applyTo: ApplyPreference.All,
    })
  ).slice(1)

  for (const target of targets) {
    await bestEffort({
      operation: () =>
        database.transaction((transaction) =>
          mirrorInto({
            transaction,
            kind,
            from: scope,
            to: target,
            id: idOf(result),
            before,
          }),
        ),
    })
  }

  return result
}

export interface RemovedEverywhereProps {
  scope: Scope
  apply: ApplyTarget | undefined
  kind: MirrorKind.Tags | MirrorKind.Sprints
  id: string
  operation: (target: Scope, id: string) => Promise<unknown>
}

/** Usunięcie: po usunięciu w bieżącej przestrzeni usuwa odpowiedniki w pozostałych. */
export async function removedEverywhere(
  props: RemovedEverywhereProps,
): Promise<void> {
  const { scope, apply, kind, id, operation } = props

  const isSingleWorkspace = apply !== ApplyPreference.All
  if (isSingleWorkspace) {
    await operation(scope, id)

    return
  }

  const before = await snapshot({ kind, scope, id })

  await operation(scope, id)

  if (!before) {
    return
  }

  const targets = (
    await applyTargets({
      transaction: database,
      scope,
      applyTo: ApplyPreference.All,
    })
  ).slice(1)

  for (const target of targets) {
    const match = await counterpart({
      transaction: database,
      kind,
      target,
      before,
    })
    if (match) {
      await bestEffort({ operation: () => operation(target, match.id) })
    }
  }
}

interface CounterpartProps {
  transaction: Tx
  kind: MirrorKind
  target: Scope
  before: Snapshot
}

async function counterpart(props: CounterpartProps): Promise<RowId | null> {
  const { transaction, kind, target, before } = props

  const isSprints = kind === MirrorKind.Sprints
  if (isSprints) {
    const rows = await transaction
      .select()
      .from(schema.sprints)
      .where(inScope({ table: schema.sprints, scope: target }))

    return (
      rows.find((row) => row.syncId === before.syncId) ??
      rows.find((row) => {
        const isSameDates =
          row.startsOn === before.startsOn && row.endsOn === before.endsOn

        return isSameDates
      }) ??
      null
    )
  }

  const isWorkTypes = kind === MirrorKind.WorkTypes
  const isStatuses = kind === MirrorKind.Statuses

  const table = isWorkTypes
    ? schema.taskTypes
    : isStatuses
      ? schema.taskStatuses
      : schema.tags
  const rows = await transaction
    .select({ id: table.id, syncId: table.syncId, name: table.name })
    .from(table as typeof schema.tags)
    .where(inScope({ table, scope: target }))

  const sameNameRow = before.name
    ? rows.find(
        (row) =>
          lowerName({ value: row.name }) === lowerName({ value: before.name! }),
      )
    : undefined

  return rows.find((row) => row.syncId === before.syncId) ?? sameNameRow ?? null
}

interface MirrorIntoProps {
  transaction: Tx
  kind: MirrorKind
  from: Scope
  to: Scope
  id: string
  before: Snapshot | null
}

async function mirrorInto(props: MirrorIntoProps) {
  const { transaction, kind, from, to, id, before } = props

  const source = await sourceRow({ transaction, kind, scope: from, id })
  if (!source) {
    return
  }

  const hasName = 'name' in source

  const sourceName = hasName ? source.name : null
  const hasStartsOn = 'startsOn' in source

  const startsOn = hasStartsOn ? source.startsOn : null
  const hasEndsOn = 'endsOn' in source

  const endsOn = hasEndsOn ? source.endsOn : null

  const match = await counterpart({
    transaction,
    kind,
    target: to,
    before: before ?? {
      syncId: source.syncId,
      name: sourceName,
      startsOn: startsOn,
      endsOn: endsOn,
    },
  })

  await mirrorWriters[kind]({ transaction, source, match, from, to })
}

interface MirrorWriterProps {
  transaction: Tx
  source: MirrorSource
  match: RowId | null
  from: Scope
  to: Scope
}

/** Typ pracy: aktualizacja odpowiednika albo nowy typ na końcu listy. */
async function mirrorWorkType(props: MirrorWriterProps) {
  const { transaction, source, match, to } = props

  const sourceTaskType = source as typeof schema.taskTypes.$inferSelect
  const {
    id: _id,
    userId: _userId,
    workspaceId: _workspaceId,
    createdAt: _createdAt,
    ...data
  } = sourceTaskType
  if (match) {
    await transaction
      .update(schema.taskTypes)
      .set(data)
      .where(eq(schema.taskTypes.id, match.id))
  } else {
    await transaction.insert(schema.taskTypes).values({
      ...data,
      sortOrder: await nextOrder({
        transaction,
        table: schema.taskTypes,
        scope: to,
      }),
      ...owner({ scope: to }),
    })
  }
}

/** Status: bez osierocenia kategorii i z jednym domyślnym statusem. */
async function mirrorStatus(props: MirrorWriterProps) {
  const { transaction, source, match, to } = props

  const sourceStatus = source as typeof schema.taskStatuses.$inferSelect
  const {
    id: _id,
    userId: _userId,
    workspaceId: _workspaceId,
    sortOrder: _sortOrder,
    ...data
  } = sourceStatus
  const restoresMatch = match && data.archivedAt
  if (restoresMatch) {
    // Archiwizacja nie może zostawić grupy bez aktywnego statusu.
    const [left] = await transaction
      .select({ n: sql<number>`count(*)::int` })
      .from(schema.taskStatuses)
      .where(
        and(
          inScope({ table: schema.taskStatuses, scope: to }),
          eq(schema.taskStatuses.category, data.category),
          isNull(schema.taskStatuses.archivedAt),
          ne(schema.taskStatuses.id, match.id),
        ),
      )
    const isUnused = (left?.n ?? 0) === 0
    if (isUnused) {
      return
    }
  }

  if (data.isDefault) {
    await transaction
      .update(schema.taskStatuses)
      .set({ isDefault: false })
      .where(inScope({ table: schema.taskStatuses, scope: to }))
  }

  if (match) {
    await transaction
      .update(schema.taskStatuses)
      .set(data)
      .where(eq(schema.taskStatuses.id, match.id))
  } else {
    await transaction.insert(schema.taskStatuses).values({
      ...data,
      sortOrder: await nextOrder({
        transaction,
        table: schema.taskStatuses,
        scope: to,
      }),
      ...owner({ scope: to }),
    })
  }
}

/** Tag: aktualizacja odpowiednika albo nowy tag. */
async function mirrorTag(props: MirrorWriterProps) {
  const { transaction, source, match, to } = props

  const sourceTag = source as typeof schema.tags.$inferSelect
  const {
    id: _id,
    userId: _userId,
    workspaceId: _workspaceId,
    ...data
  } = sourceTag
  if (match) {
    await transaction
      .update(schema.tags)
      .set(data)
      .where(eq(schema.tags.id, match.id))
  } else {
    await transaction
      .insert(schema.tags)
      .values({ ...data, ...owner({ scope: to }) })
  }
}

/** Sprint: cele czasu na typach z przestrzeni docelowej, bez nachodzenia na inne sprinty. */
async function mirrorSprint(props: MirrorWriterProps) {
  const { transaction, source, match, from, to } = props

  const sourceSprint = source as typeof schema.sprints.$inferSelect
  const {
    id: _id,
    userId: _userId,
    workspaceId: _workspaceId,
    ...data
  } = sourceSprint
  const types = await taskTypeMap({ transaction, from, to })
  const values = {
    ...data,
    timeGoals: sourceSprint.timeGoals.flatMap((sprintTimeGoal) => {
      const typeId = types.get(sprintTimeGoal.taskTypeId)

      const mappedGoals = typeId
        ? [{ ...sprintTimeGoal, taskTypeId: typeId }]
        : []

      return mappedGoals
    }),
  }
  // Sprinty w przestrzeni nie mogą na siebie nachodzić (poza tym, który zmieniamy).
  const matchFilter = match ? ne(schema.sprints.id, match.id) : undefined

  const overlapping = await transaction
    .select({ id: schema.sprints.id })
    .from(schema.sprints)
    .where(
      and(
        inScope({ table: schema.sprints, scope: to }),
        matchFilter,
        sql`${schema.sprints.startsOn} <= ${values.endsOn} and ${schema.sprints.endsOn} >= ${values.startsOn}`,
      ),
    )
  if (overlapping.length) {
    return
  }

  if (match) {
    await transaction
      .update(schema.sprints)
      .set(values)
      .where(eq(schema.sprints.id, match.id))
  } else {
    await transaction
      .insert(schema.sprints)
      .values({ ...values, ...owner({ scope: to }) })
  }
}

/** Rejestr: rodzaj elementu → zapis jego kopii w przestrzeni docelowej. */
const mirrorWriters: Record<
  MirrorKind,
  (props: MirrorWriterProps) => Promise<void>
> = {
  [MirrorKind.WorkTypes]: mirrorWorkType,
  [MirrorKind.Statuses]: mirrorStatus,
  [MirrorKind.Tags]: mirrorTag,
  [MirrorKind.Sprints]: mirrorSprint,
}

interface NextOrderProps {
  transaction: Tx
  table: typeof schema.taskTypes | typeof schema.taskStatuses
  scope: Scope
}

async function nextOrder(props: NextOrderProps) {
  const { transaction, table, scope } = props

  const [row] = await transaction
    .select({ n: sql<number>`coalesce(max(${table.sortOrder}) + 1, 0)::int` })
    .from(table as typeof schema.taskStatuses)
    .where(inScope({ table, scope }))

  return row?.n ?? 0
}
