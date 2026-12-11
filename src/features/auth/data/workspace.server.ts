import type { Locale } from '#/i18n/config'
import type { Tx } from '#/server/db/client'
import * as schema from '#/server/db/schema'
import { owner } from '#/server/db/scope'
import type { Scope } from '#/server/db/scope'
import { seedWorkspace } from '#/server/seed-data'
import { defaultWorkspaceName } from '#/features/workspaces/domain/workspaces'

export interface CreateAccountDataProps {
  transaction: Tx
  userId: string
  locale: Locale
  timezone: string
  withSamples?: boolean
}

/**
 * Dane startowe nowego konta: ustawienia konta i pierwsza przestrzeń z konfiguracją
 * (te same dane, które widział tryb demo).
 */
export async function createAccountData(props: CreateAccountDataProps) {
  const { transaction, userId, locale, timezone, withSamples = false } = props

  await transaction.insert(schema.userSettings).values({
    userId,
    weekStartsOn: 1,
    timezone,
    locale,
    dailyReminderAt: null,
  })
  const [workspace] = await transaction
    .insert(schema.workspaces)
    .values({
      userId,
      name: defaultWorkspaceName({ locale }),
      color: '#3D3BF3',
    })
    .returning()

  await seedWorkspaceData({
    transaction,
    scope: { userId, workspaceId: workspace!.id },
    locale,
    timezone,
    withSamples,
  })

  return workspace!
}

export interface SeedWorkspaceDataProps {
  transaction: Tx
  scope: Scope
  locale: Locale
  timezone: string
  withSamples?: boolean
}

export interface OwnProps<T extends object> {
  rows: Array<T>
}

/** Konfiguracja startowa przestrzeni: ustawienia dnia, skala SP, rodzaje pracy, statusy, kadencja. */
export async function seedWorkspaceData(props: SeedWorkspaceDataProps) {
  const { transaction, scope, locale, timezone, withSamples = false } = props

  const workspace = seedWorkspace({ locale, withSamples, timezone })

  const own = <T extends object>(props: OwnProps<T>) => {
    const { rows } = props

    return rows.map((row) => ({ ...row, ...owner({ scope }) }))
  }

  await transaction.insert(schema.workspaceSettings).values({
    ...owner({ scope }),
    workdayTargetMinutes: workspace.settings.workdayTargetMinutes,
    workingDays: workspace.settings.workingDays,
    timeRoundingMinutes: workspace.settings.timeRoundingMinutes,
    summaryTemplate: workspace.settings.summaryTemplate,
    breakMinutes: workspace.settings.breakMinutes,
  })
  await transaction
    .insert(schema.storyPointScale)
    .values(own({ rows: workspace.spScale }))
  await transaction.insert(schema.taskTypes).values(
    own({ rows: workspace.taskTypes }).map((row) => {
      const archivedAt = row.archivedAt ? new Date(row.archivedAt) : null

      return {
        ...row,
        archivedAt,
      }
    }),
  )
  await transaction.insert(schema.taskStatuses).values(
    own({ rows: workspace.statuses }).map((row) => {
      const archivedDate = row.archivedAt ? new Date(row.archivedAt) : null

      return {
        ...row,
        archivedAt: archivedDate,
      }
    }),
  )

  if (workspace.cadence) {
    await transaction
      .insert(schema.sprintCadences)
      .values({ ...owner({ scope }), ...workspace.cadence })
  }

  if (workspace.projects.length) {
    await transaction.insert(schema.projects).values(
      own({ rows: workspace.projects }).map((row) => {
        const archivedOn = row.archivedAt ? new Date(row.archivedAt) : null

        return {
          ...row,
          archivedAt: archivedOn,
        }
      }),
    )
  }

  if (workspace.tags.length) {
    await transaction.insert(schema.tags).values(own({ rows: workspace.tags }))
  }

  if (workspace.templates.length) {
    await transaction
      .insert(schema.quickTemplates)
      .values(own({ rows: workspace.templates }))
  }

  const entries = workspace.entries ?? []
  if (entries.length) {
    await transaction.insert(schema.timeEntries).values(
      own({ rows: entries }).map((entry) => {
        const startedAt = entry.startedAt ? new Date(entry.startedAt) : null
        const finishedAt = entry.finishedAt ? new Date(entry.finishedAt) : null

        const createdAt = new Date(entry.createdAt)

        return {
          ...entry,
          startedAt,
          createdAt,
          finishedAt,
        }
      }),
    )
  }
}
