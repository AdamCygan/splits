import { createFileRoute } from '@tanstack/react-router'
import { ReportsPage } from '#/features/reports/views/reports-page'
import { getLocale } from '#/i18n/locale'
import { reportsMessages } from '#/i18n/messages/reports'
import { site } from '#/config/site'

interface ReportsSearch {
  sprint?: string
}

export const Route = createFileRoute('/app/analytics')({
  /** ?sprint=<id>: raport otwarty od razu na wybranym sprincie (linki ze strony Sprinty). */
  validateSearch: (search: Record<string, unknown>): ReportsSearch => {
    const { sprint: rawSprint } = search

    const isSprintId =
      typeof rawSprint === 'string' && /^[0-9a-f-]{36}$/.test(rawSprint)

    const validSearch = isSprintId ? { sprint: rawSprint } : {}

    return validSearch
  },
  head: () => ({
    meta: [
      { title: `${reportsMessages[getLocale()].pageTitle} | ${site.name}` },
    ],
  }),
  component: ReportsRoute,
})

function ReportsRoute() {
  const { sprint } = Route.useSearch()

  return <ReportsPage key={sprint ?? 'default'} initialSprintId={sprint} />
}
