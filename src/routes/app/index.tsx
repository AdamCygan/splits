import { createFileRoute } from '@tanstack/react-router'
import { isValidDate } from '#/shared/domain/dates'
import { TodayPage } from '#/features/time-entries/views/today'
import type { TodayRequest } from '#/features/time-entries/views/today'
import { getLocale } from '#/i18n/locale'
import { entriesMessages } from '#/i18n/messages/entries'
import { site } from '#/config/site'
import { TimerMode } from '#/features/time-entries/domain/entry-form'
import type { DraftMode } from '#/features/time-entries/domain/entry-form'
import { TimeInputMode } from '#/features/settings/data/dto'
import { TIME_RE } from '#/features/task-types/domain/rules'

interface TodaySearch extends TodayRequest {
  date?: string
}

const MODES: ReadonlyArray<DraftMode> = [
  TimerMode.Timer,
  TimeInputMode.Range,
  TimeInputMode.Duration,
]

export const Route = createFileRoute('/app/')({
  /**
   * ?date=YYYY-MM-DD: inny dzień niż dziś, np. żeby dopisać zapomniane wpisy.
   * ?log=tytuł&mode=timer oraz ?template=id: polecenia z palety (Ctrl+K), wykonywane raz.
   */
  validateSearch: (search: Record<string, unknown>): TodaySearch => {
    const {
      date: rawDate,
      log: rawLog,
      mode: rawMode,
      template: rawTemplate,
      from: rawFrom,
      to: rawTo,
    } = search

    const isValidDateParam =
      typeof rawDate === 'string' && isValidDate({ value: rawDate })

    const optionalDate = isValidDateParam ? { date: rawDate } : {}
    const searchLog = rawLog
    const isLogString = typeof searchLog === 'string'

    const optionalLog = isLogString ? { log: searchLog.slice(0, 200) } : {}
    const isModeStringAndModeInMODES =
      typeof rawMode === 'string' &&
      (MODES as ReadonlyArray<string>).includes(rawMode)

    const optionalMode = isModeStringAndModeInMODES
      ? { mode: rawMode as TodayRequest['mode'] }
      : {}
    const isTemplateString = typeof rawTemplate === 'string'

    const optionalTemplate = isTemplateString ? { template: rawTemplate } : {}
    const isFromTime = typeof rawFrom === 'string' && TIME_RE.test(rawFrom)
    const isToTime = typeof rawTo === 'string' && TIME_RE.test(rawTo)
    const isRange = isFromTime && isToTime

    const optionalRange = isRange ? { from: rawFrom, to: rawTo } : {}

    return {
      ...optionalDate,
      ...optionalLog,
      ...optionalMode,
      ...optionalTemplate,
      ...optionalRange,
    }
  },
  head: () => ({
    meta: [
      { title: `${entriesMessages[getLocale()].pageTitle} | ${site.name}` },
    ],
  }),
  component: TodayRoute,
})

function TodayRoute() {
  const { date, log, mode, template, from, to } = Route.useSearch()
  const navigate = Route.useNavigate()

  return (
    <TodayPage
      date={date}
      request={{ log, mode, template, from, to }}
      onRequestDone={() => {
        const search = date ? { date } : {}

        return void navigate({ search: search, replace: true })
      }}
      onDateChange={(next, today) => {
        const isToday = next === today

        const daySearch = isToday ? {} : { date: next }

        return void navigate({
          search: daySearch,
          replace: true,
        })
      }}
    />
  )
}
