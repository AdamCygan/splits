import { and, eq } from 'drizzle-orm'
import { currentUser } from '#/features/account/data/server/repository.server'
import { hasProAccess } from '#/features/billing/domain/plans'
import { syncCadenceSprints } from '#/features/sprints/data/server/repository.server'
import { database } from '#/server/db/client'
import type { Tx } from '#/server/db/client'
import * as schema from '#/server/db/schema'
import type { Scope } from '#/server/db/scope'
import { ApiError, notFound } from '#/server/http/errors'
import type { settingsInput } from './inputs.server'
import { toSettings } from './mappers.server'
import type { z } from 'zod'
import { ErrorCode } from '#/shared/domain/error-code'
import { ErrorReason } from '#/shared/domain/error-reason'

export type SettingsInput = z.infer<typeof settingsInput>

export interface ReadSettingsProps {
  transaction: Tx
  scope: Scope
}

/** Ustawienia konta połączone z ustawieniami dnia pracy bieżącej przestrzeni. */
export async function readSettings(props: ReadSettingsProps) {
  const { transaction, scope } = props

  const [row] = await transaction
    .select({
      account: schema.userSettings,
      workspace: schema.workspaceSettings,
    })
    .from(schema.userSettings)
    .innerJoin(
      schema.workspaceSettings,
      and(
        eq(schema.workspaceSettings.workspaceId, scope.workspaceId),
        eq(schema.workspaceSettings.userId, schema.userSettings.userId),
      ),
    )
    .where(eq(schema.userSettings.userId, scope.userId))
  if (!row) {
    throw notFound()
  }

  return toSettings({
    userSettingRow: row.account,
    workspaceSettingRow: row.workspace,
  })
}

export interface GetSettingsProps {
  scope: Scope
}

export const getSettings = (props: GetSettingsProps) => {
  const { scope } = props

  return readSettings({ transaction: database, scope })
}

export interface UpdateSettingsProps {
  scope: Scope
  input: SettingsInput
  workspaceIds?: ReadonlyArray<string>
}

/**
 * Zapis ustawień. Język, strefa, początek tygodnia i przypomnienie należą do konta, a dzień
 * pracy (cel, dni robocze, zaokrąglanie, przerwy, szablon podsumowania) do przestrzeni:
 * bieżącej albo, gdy `workspaceIds` ma więcej przestrzeni, do każdej z nich.
 * Przypomnienia e-mail są w Pro: Free może je tylko wyłączyć albo zostawić bez zmian.
 * Po zmianie dni pracy sprinty z kadencji liczą się od nowa.
 */
export async function updateSettings(props: UpdateSettingsProps) {
  const { scope, input, workspaceIds = [scope.workspaceId] } = props

  return database.transaction(async (transaction) => {
    const setsReminder = input.dailyReminderAt !== null
    if (setsReminder) {
      const [current] = await transaction
        .select({ at: schema.userSettings.dailyReminderAt })
        .from(schema.userSettings)
        .where(eq(schema.userSettings.userId, scope.userId))
      const needsProForReminder =
        current?.at !== input.dailyReminderAt &&
        !hasProAccess({ user: await currentUser({ userId: scope.userId }) })
      if (needsProForReminder) {
        throw new ApiError(
          ErrorReason.PlanProFeature,
          ErrorCode.Forbidden,
          'dailyReminderAt',
        )
      }
    }

    await transaction
      .update(schema.userSettings)
      .set({
        weekStartsOn: input.weekStartsOn,
        timezone: input.timezone,
        locale: input.locale,
        dailyReminderAt: input.dailyReminderAt,
      })
      .where(eq(schema.userSettings.userId, scope.userId))
    const hasSummaryTemplate = input.summaryTemplate?.trim()

    const summaryTemplate = hasSummaryTemplate ? input.summaryTemplate : null

    const day = {
      workdayTargetMinutes: input.workdayTargetMinutes,
      workingDays: [...new Set(input.workingDays)].sort(
        (left, right) => left - right,
      ),
      timeRoundingMinutes: input.timeRoundingMinutes,
      breakMinutes: input.breakMinutes,
      trackWorkTime: input.trackWorkTime,
      workStart: input.workStart,
      workEnd: input.workEnd,
      summaryTemplate,
    }

    for (const workspaceId of workspaceIds) {
      const target = { userId: scope.userId, workspaceId }

      await transaction
        .update(schema.workspaceSettings)
        .set(day)
        .where(
          and(
            eq(schema.workspaceSettings.workspaceId, workspaceId),
            eq(schema.workspaceSettings.userId, scope.userId),
          ),
        )
      await syncCadenceSprints({ transaction, scope: target })
    }

    return readSettings({ transaction, scope })
  })
}
