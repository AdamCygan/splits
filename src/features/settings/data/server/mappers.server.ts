import type { UserSettings } from '#/features/settings/data/dto'
import type * as schema from '#/server/db/schema'

export interface ToSettingsProps {
  userSettingRow: typeof schema.userSettings.$inferSelect
  workspaceSettingRow: typeof schema.workspaceSettings.$inferSelect
}

/** Ustawienia widziane przez aplikację: konta (język, strefa…) i dnia pracy w bieżącej przestrzeni. */
export const toSettings = (props: ToSettingsProps): UserSettings => {
  const { userSettingRow, workspaceSettingRow } = props

  const workingDays = [...workspaceSettingRow.workingDays].sort(
    (left, right) => left - right,
  )

  return {
    workdayTargetMinutes: workspaceSettingRow.workdayTargetMinutes,
    workingDays,
    weekStartsOn: userSettingRow.weekStartsOn,
    timeRoundingMinutes:
      workspaceSettingRow.timeRoundingMinutes as UserSettings['timeRoundingMinutes'],
    timezone: userSettingRow.timezone,
    locale: userSettingRow.locale,
    dailyReminderAt: userSettingRow.dailyReminderAt,
    summaryTemplate: workspaceSettingRow.summaryTemplate,
    breakMinutes: workspaceSettingRow.breakMinutes,
    trackWorkTime: workspaceSettingRow.trackWorkTime,
    workStart: workspaceSettingRow.workStart,
    workEnd: workspaceSettingRow.workEnd,
  }
}
