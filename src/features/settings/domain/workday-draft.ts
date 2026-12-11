import type { UserSettings } from '#/features/settings/data/dto'

interface IntlWithSupportedValues {
  supportedValuesOf?: (key: string) => Array<string>
}

export interface TimeZonesProps {
  current: string
}

/** Lista stref IANA z przeglądarki; na starszych silnikach przynajmniej bieżąca i UTC. */
export function timeZones(props: TimeZonesProps) {
  const { current } = props

  // Starsze przeglądarki (Safari < 15.4) nie mają supportedValuesOf.
  const formatter = Intl as unknown as IntlWithSupportedValues
  const list = formatter.supportedValuesOf?.('timeZone') ?? []

  return [...new Set(['UTC', current, ...list])].sort()
}

/** Dzienny limit przerw do wyboru (minuty); 0 = bez limitu. */
export const BREAK_OPTIONS = [0, 10, 15, 20, 30, 45, 60, 90, 120]

export interface Draft extends UserSettings {
  targetHours: string
  reminderOn: boolean
  reminderTime: string
}

export interface ToDraftProps {
  userSettings: UserSettings
}

export const toDraft = (props: ToDraftProps): Draft => {
  const { userSettings } = props

  const targetHours = String(userSettings.workdayTargetMinutes / 60)
  const reminderOn = userSettings.dailyReminderAt !== null
  const reminderTime = userSettings.dailyReminderAt ?? '17:00'

  return {
    ...userSettings,
    targetHours,
    reminderOn,
    reminderTime,
  }
}
