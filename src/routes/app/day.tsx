import { createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { isValidDate, todayIn } from '#/shared/domain/dates'
import { DayPage } from '#/features/day/views/day-page'
import { settingsQuery } from '#/features/settings/data/client/queries'
import { getLocale } from '#/i18n/locale'
import { dayViewMessages } from '#/i18n/messages/day-view'
import { site } from '#/config/site'

interface DaySearch {
  date?: string
}

export const Route = createFileRoute('/app/day')({
  /** ?date=YYYY-MM-DD: dzień z wykresu w Raportach; bez daty = dziś. */
  validateSearch: (search: Record<string, unknown>): DaySearch => {
    const { date: rawDate } = search

    const isValidDateParam =
      typeof rawDate === 'string' && isValidDate({ value: rawDate })

    const validSearch = isValidDateParam ? { date: rawDate } : {}

    return validSearch
  },
  head: () => ({
    meta: [
      { title: `${dayViewMessages[getLocale()].seoTitle} | ${site.name}` },
    ],
  }),
  component: DayRoute,
})

function DayRoute() {
  const { date } = Route.useSearch()
  const settings = useQuery(settingsQuery).data
  const day = date ?? todayIn({ timeZone: settings?.timezone })

  return <DayPage key={day} date={day} />
}
