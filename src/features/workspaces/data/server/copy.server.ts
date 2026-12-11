import { eq, sql } from 'drizzle-orm'
import { syncCadenceSprints } from '#/features/sprints/data/server/repository.server'
import { CopyKind } from '#/features/workspaces/domain/workspaces'
import type { Tx } from '#/server/db/client'
import { lowerName } from '#/server/db/helpers'
import * as schema from '#/server/db/schema'
import { inScope, owner } from '#/server/db/scope'
import type { Scope } from '#/server/db/scope'

export interface CopyIntoProps {
  transaction: Tx
  from: Scope
  to: Scope
  kinds: ReadonlyArray<CopyKind>
}

export interface HasProps {
  copyKind: CopyKind
}

/**
 * Kopiowanie między przestrzeniami konta. Kopia łączy się z tym, co już jest w docelowej:
 * ten sam element (ten sam sync_id albo, dla elementów z nazwą, ta sama nazwa) dostaje dane
 * ze źródła i wspólny sync_id, a brakujące powstają. Nic w docelowej nie jest usuwane,
 * poza skalą SP, którą zastępuje skala źródła.
 */
export async function copyInto(props: CopyIntoProps) {
  const { transaction, from, to, kinds } = props

  const has = (props: HasProps) => {
    const { copyKind } = props

    return kinds.includes(copyKind)
  }

  const copiesWorkTypes = has({ copyKind: CopyKind.WorkTypes })
  if (copiesWorkTypes) {
    await copyTaskTypes({ transaction, from, to })
  }

  const copiesStatuses = has({ copyKind: CopyKind.Statuses })
  if (copiesStatuses) {
    await copyStatuses({ transaction, from, to })
  }

  const copiesTags = has({ copyKind: CopyKind.Tags })
  if (copiesTags) {
    await copyTags({ transaction, from, to })
  }

  const copiesStoryPoints = has({ copyKind: CopyKind.StoryPoints })
  if (copiesStoryPoints) {
    await copyScale({ transaction, from, to })
  }

  const copiesWorkday = has({ copyKind: CopyKind.Workday })
  if (copiesWorkday) {
    await copyWorkday({ transaction, from, to })
  }

  const copiesTemplates = has({ copyKind: CopyKind.Templates })
  if (copiesTemplates) {
    await copyTemplates({ transaction, from, to })
  }

  const copiesDaysOff = has({ copyKind: CopyKind.DaysOff })
  if (copiesDaysOff) {
    await copyDaysOff({ transaction, from, to })
  }

  const copiesSprints = has({ copyKind: CopyKind.Sprints })
  if (copiesSprints) {
    await copySprints({ transaction, from, to })
  }
}

interface Named {
  id: string
  syncId: string
  name: string
}

interface SyncKey {
  syncId: string
  name: string
}

export interface FindCounterpartProps<T extends Named> {
  rows: ReadonlyArray<T>
  source: SyncKey
}

/** Odpowiednik elementu w docelowej przestrzeni: po sync_id, a gdy go nie ma, po nazwie. */
export function findCounterpart<T extends Named>(
  props: FindCounterpartProps<T>,
) {
  const { rows, source } = props

  return (
    rows.find((named) => named.syncId === source.syncId) ??
    rows.find(
      (named) =>
        lowerName({ value: named.name }) === lowerName({ value: source.name }),
    ) ??
    null
  )
}

export interface TaskTypeMapProps {
  transaction: Tx
  from: Scope
  to: Scope
}

/** Mapa id rodzaju pracy: źródło → docelowa przestrzeń (bez zmian w docelowej). */
export async function taskTypeMap(props: TaskTypeMapProps) {
  const { transaction, from, to } = props

  const [source, target] = await Promise.all([
    transaction
      .select()
      .from(schema.taskTypes)
      .where(inScope({ table: schema.taskTypes, scope: from })),
    transaction
      .select()
      .from(schema.taskTypes)
      .where(inScope({ table: schema.taskTypes, scope: to })),
  ])
  const map = new Map<string, string>()

  for (const sourceRows of source) {
    const match = findCounterpart({ rows: target, source: sourceRows })
    if (match) {
      map.set(sourceRows.id, match.id)
    }
  }

  return map
}

interface CopyTaskTypesProps {
  transaction: Tx
  from: Scope
  to: Scope
}

async function copyTaskTypes(props: CopyTaskTypesProps) {
  const { transaction, from, to } = props

  const [source, target] = await Promise.all([
    transaction
      .select()
      .from(schema.taskTypes)
      .where(inScope({ table: schema.taskTypes, scope: from })),
    transaction
      .select()
      .from(schema.taskTypes)
      .where(inScope({ table: schema.taskTypes, scope: to })),
  ])

  for (const sourceRows of source) {
    const {
      id: _id,
      userId: _userId,
      workspaceId: _workspaceId,
      createdAt: _createdAt,
      ...data
    } = sourceRows
    const match = findCounterpart({ rows: target, source: sourceRows })
    if (match) {
      await transaction
        .update(schema.taskTypes)
        .set(data)
        .where(eq(schema.taskTypes.id, match.id))
    } else {
      await transaction
        .insert(schema.taskTypes)
        .values({ ...data, ...owner({ scope: to }) })
    }
  }
}

interface CopyStatusesProps {
  transaction: Tx
  from: Scope
  to: Scope
}

async function copyStatuses(props: CopyStatusesProps) {
  const { transaction, from, to } = props

  const [source, target] = await Promise.all([
    transaction
      .select()
      .from(schema.taskStatuses)
      .where(inScope({ table: schema.taskStatuses, scope: from })),
    transaction
      .select()
      .from(schema.taskStatuses)
      .where(inScope({ table: schema.taskStatuses, scope: to })),
  ])
  // Status domyślny jest jeden na przestrzeń: przejmuje go odpowiednik domyślnego ze źródła.
  const hasDefault = source.some((sourceRow) => sourceRow.isDefault)
  if (hasDefault) {
    await transaction
      .update(schema.taskStatuses)
      .set({ isDefault: false })
      .where(inScope({ table: schema.taskStatuses, scope: to }))
  }

  for (const sourceRows of source) {
    const {
      id: _id,
      userId: _userId,
      workspaceId: _workspaceId,
      ...data
    } = sourceRows
    const match = findCounterpart({ rows: target, source: sourceRows })
    if (match) {
      await transaction
        .update(schema.taskStatuses)
        .set(data)
        .where(eq(schema.taskStatuses.id, match.id))
    } else {
      await transaction
        .insert(schema.taskStatuses)
        .values({ ...data, ...owner({ scope: to }) })
    }
  }
}

interface CopyTagsProps {
  transaction: Tx
  from: Scope
  to: Scope
}

async function copyTags(props: CopyTagsProps) {
  const { transaction, from, to } = props

  const [source, target] = await Promise.all([
    transaction
      .select()
      .from(schema.tags)
      .where(inScope({ table: schema.tags, scope: from })),
    transaction
      .select()
      .from(schema.tags)
      .where(inScope({ table: schema.tags, scope: to })),
  ])

  for (const sourceRows of source) {
    const {
      id: _id,
      userId: _userId,
      workspaceId: _workspaceId,
      ...data
    } = sourceRows
    const match = findCounterpart({ rows: target, source: sourceRows })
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
}

interface CopyScaleProps {
  transaction: Tx
  from: Scope
  to: Scope
}

async function copyScale(props: CopyScaleProps) {
  const { transaction, from, to } = props

  const source = await transaction
    .select()
    .from(schema.storyPointScale)
    .where(inScope({ table: schema.storyPointScale, scope: from }))

  await transaction
    .delete(schema.storyPointScale)
    .where(inScope({ table: schema.storyPointScale, scope: to }))

  if (source.length) {
    await transaction.insert(schema.storyPointScale).values(
      source.map((sourceRow) => ({
        points: sourceRow.points,
        maxMinutes: sourceRow.maxMinutes,
        ...owner({ scope: to }),
      })),
    )
  }
}

interface CopyWorkdayProps {
  transaction: Tx
  from: Scope
  to: Scope
}

async function copyWorkday(props: CopyWorkdayProps) {
  const { transaction, from, to } = props

  const [source] = await transaction
    .select()
    .from(schema.workspaceSettings)
    .where(eq(schema.workspaceSettings.workspaceId, from.workspaceId))
  if (!source) {
    return
  }

  const {
    workspaceId: _workspaceId,
    userId: _userId,
    updatedAt: _updatedAt,
    ...data
  } = source

  await transaction
    .update(schema.workspaceSettings)
    .set(data)
    .where(eq(schema.workspaceSettings.workspaceId, to.workspaceId))
  await syncCadenceSprints({ transaction, scope: to })
}

interface CopyTemplatesProps {
  transaction: Tx
  from: Scope
  to: Scope
}

/**
 * Szablony: rodzaj pracy przechodzi na odpowiednik w docelowej przestrzeni (bez niego szablon
 * jest pomijany), projekt nie (projekty są osobne), a zajęty skrót zostaje pusty.
 */
async function copyTemplates(props: CopyTemplatesProps) {
  const { transaction, from, to } = props

  const [source, target, types] = await Promise.all([
    transaction
      .select()
      .from(schema.quickTemplates)
      .where(inScope({ table: schema.quickTemplates, scope: from })),
    transaction
      .select()
      .from(schema.quickTemplates)
      .where(inScope({ table: schema.quickTemplates, scope: to })),
    taskTypeMap({ transaction, from, to }),
  ])
  const hotkeys = new Set(
    target
      .map((targetRow) => targetRow.hotkey)
      .filter((hotkey) => hotkey !== null),
  )
  let order = target.length

  for (const sourceRows of source) {
    const taskTypeId = types.get(sourceRows.taskTypeId)
    if (!taskTypeId) {
      continue
    }

    const match = target.find(
      (targetRow) =>
        lowerName({ value: targetRow.label }) ===
        lowerName({ value: sourceRows.label }),
    )
    const hasAskProjectOrHasProjectId =
      sourceRows.askProject || sourceRows.projectId !== null

    const data = {
      taskTypeId,
      projectId: null,
      askProject: hasAskProjectOrHasProjectId,
      label: sourceRows.label,
      title: sourceRows.title,
      storyPoints: sourceRows.storyPoints,
      defaultDurationMinutes: sourceRows.defaultDurationMinutes,
      schedule: sourceRows.schedule,
    }
    if (match) {
      await transaction
        .update(schema.quickTemplates)
        .set(data)
        .where(eq(schema.quickTemplates.id, match.id))
      continue
    }

    const hasHotkeyAndIsNotHotkeyInHotkeys =
      sourceRows.hotkey !== null && !hotkeys.has(sourceRows.hotkey)

    const hotkey = hasHotkeyAndIsNotHotkeyInHotkeys ? sourceRows.hotkey : null
    const hasHotkey = hotkey !== null
    if (hasHotkey) {
      hotkeys.add(hotkey)
    }

    await transaction
      .insert(schema.quickTemplates)
      .values({ ...data, hotkey, sortOrder: order++, ...owner({ scope: to }) })
  }
}

interface CopyDaysOffProps {
  transaction: Tx
  from: Scope
  to: Scope
}

async function copyDaysOff(props: CopyDaysOffProps) {
  const { transaction, from, to } = props

  const source = await transaction
    .select()
    .from(schema.daysOff)
    .where(inScope({ table: schema.daysOff, scope: from }))
  const hasNoSource = source.length === 0
  if (hasNoSource) {
    return
  }

  await transaction
    .insert(schema.daysOff)
    .values(
      source.map((sourceRow) => ({
        date: sourceRow.date,
        kind: sourceRow.kind,
        note: sourceRow.note,
        ...owner({ scope: to }),
      })),
    )
    .onConflictDoUpdate({
      target: [schema.daysOff.workspaceId, schema.daysOff.date],
      set: { kind: sql`excluded.kind`, note: sql`excluded.note` },
    })
}

interface CopySprintsProps {
  transaction: Tx
  from: Scope
  to: Scope
}

/**
 * Sprinty: kadencja zastępuje kadencję docelowej, a sprinty łączą się po sync_id albo po
 * tych samych datach. Cele czasowe przechodzą na odpowiadające rodzaje pracy.
 */
async function copySprints(props: CopySprintsProps) {
  const { transaction, from, to } = props

  const [[cadence], source, target, types] = await Promise.all([
    transaction
      .select()
      .from(schema.sprintCadences)
      .where(inScope({ table: schema.sprintCadences, scope: from })),
    transaction
      .select()
      .from(schema.sprints)
      .where(inScope({ table: schema.sprints, scope: from })),
    transaction
      .select()
      .from(schema.sprints)
      .where(inScope({ table: schema.sprints, scope: to })),
    taskTypeMap({ transaction, from, to }),
  ])

  await transaction
    .delete(schema.sprintCadences)
    .where(inScope({ table: schema.sprintCadences, scope: to }))

  if (cadence) {
    const { workspaceId: _workspaceId, userId: _userId, ...data } = cadence

    await transaction
      .insert(schema.sprintCadences)
      .values({ ...data, ...owner({ scope: to }) })
  }

  for (const sourceRows of source) {
    const {
      id: _id,
      userId: _userId,
      workspaceId: _workspaceId,
      ...data
    } = sourceRows
    const values = {
      ...data,
      timeGoals: sourceRows.timeGoals.flatMap((sprintTimeGoal) => {
        const id = types.get(sprintTimeGoal.taskTypeId)

        const mappedGoals = id ? [{ ...sprintTimeGoal, taskTypeId: id }] : []

        return mappedGoals
      }),
    }
    const match =
      target.find((targetRow) => targetRow.syncId === sourceRows.syncId) ??
      target.find((targetRow) => {
        const isSameDates =
          targetRow.startsOn === sourceRows.startsOn &&
          targetRow.endsOn === sourceRows.endsOn

        return isSameDates
      })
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

  await syncCadenceSprints({ transaction, scope: to })
}
