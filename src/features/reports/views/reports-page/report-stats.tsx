import { StatGrid, StatTile } from '#/components/ui/stats'
import { useFormat, useMessages } from '#/i18n/context'
import { fmt } from '#/i18n/format'
import { reportsMessages } from '#/i18n/messages/reports'
import type { ReportsViewModel } from '../../controllers/use-reports'

export interface ReportStatsProps {
  viewModel: ReportsViewModel
}

/** Liczby okresu: czas (z nadgodzinami i przedłużeniami), SP, zadania, czas na SP, estymaty. */
export function ReportStats(props: ReportStatsProps) {
  const { viewModel } = props

  const messages = useMessages({ dictionary: reportsMessages })
  const format = useFormat()
  const { totals } = viewModel
  const estimated = totals.estimated
  const diff = estimated.actualMinutes - estimated.estimateMinutes
  const estimateDiff = format.delta(diff, messages.stats)
  const hasOvertimeMinutes = totals.overtimeMinutes > 0

  const overtimeMinutesItem = hasOvertimeMinutes
    ? fmt({
        template: messages.stats.overtime,
        variables: {
          time: format.minutes(totals.overtimeMinutes),
        },
      })
    : null
  const hasExtensionMinutes = totals.extensionMinutes > 0

  const extensionMinutesItem = hasExtensionMinutes
    ? fmt({
        template: messages.stats.extension,
        variables: {
          time: format.minutes(totals.extensionMinutes),
        },
      })
    : null

  const timeHint =
    [overtimeMinutesItem, extensionMinutesItem].filter(Boolean).join('; ') ||
    undefined

  const hasTasks = estimated.tasks > 0

  const statGridCols = hasTasks ? 5 : 4
  const minutesPerSp = totals.minutesPerSp
  const noMinutesPerSp = minutesPerSp === null

  const statTileValue = noMinutesPerSp
    ? messages.stats.none
    : format.minutes(minutesPerSp)

  return (
    <StatGrid cols={statGridCols} className="mb-6">
      <StatTile
        label={messages.stats.time}
        value={format.minutes(totals.minutes)}
        hint={timeHint}
      />
      <StatTile
        label={messages.stats.sp}
        value={format.sp(totals.storyPoints)}
      />
      <StatTile
        label={messages.stats.tasks}
        value={format.number(totals.tasks, 0)}
      />
      <StatTile
        label={messages.stats.perSp}
        value={statTileValue}
        hint={messages.stats.perSpHint}
      />
      {hasTasks && (
        <StatTile
          className="col-span-2 lg:col-span-1"
          label={messages.stats.estimate}
          value={fmt({
            template: messages.stats.estimateValue,
            variables: {
              actual: format.minutes(estimated.actualMinutes),
              estimate: format.minutes(estimated.estimateMinutes),
            },
          })}
          hint={format
            .plural(messages.stats.estimateHint, estimated.tasks)
            .replace('{diff}', estimateDiff)}
        />
      )}
    </StatGrid>
  )
}
