import { StatGrid, StatTile } from '#/components/ui/stats'
import { useFormat, useI18n, useMessages } from '#/i18n/context'
import { fmt, formatDate } from '#/i18n/format'
import { taskViewMessages } from '#/i18n/messages/task-view'
import type { TaskViewModel } from '../../controllers/use-task'

export interface TaskStatsProps {
  viewModel: TaskViewModel
}

export interface DateShortProps {
  isoDate: string
}

/** Czas (wobec estymaty albo na SP), sesje, dni i przerwania w pracy nad zadaniem. */
export function TaskStats(props: TaskStatsProps) {
  const { viewModel } = props

  const messages = useMessages({ dictionary: taskViewMessages }).stats
  const format = useFormat()
  const { locale } = useI18n()
  const { insights, estimate, sp: storyPoints } = viewModel
  if (!insights) {
    return null
  }

  const dateShort = (props: DateShortProps) => {
    const { isoDate } = props

    return formatDate({
      locale,
      date: isoDate,
      options: { day: 'numeric', month: 'short' },
    })
  }

  const hasEstimate = estimate !== null

  const minutes = insights.minutes
  const estimateItem = hasEstimate
    ? fmt({
        template: messages.estimate,
        variables: {
          estimate: format.minutes(estimate),
          diff: format.delta(viewModel.overEstimate, messages),
        },
      })
    : storyPoints
      ? `${format.minutes(Math.round(minutes / storyPoints))} / SP`
      : null
  const hasOvertimeMinutes = insights.overtimeMinutes > 0

  const overtimeMinutesItem = hasOvertimeMinutes
    ? fmt({
        template: messages.extra,
        variables: {
          overtime: format.minutes(insights.overtimeMinutes),
        },
      })
    : null
  const hasExtensionMinutes = insights.extensionMinutes > 0

  const extensionMinutesItem = hasExtensionMinutes
    ? fmt({
        template: messages.extension,
        variables: {
          time: format.minutes(insights.extensionMinutes),
        },
      })
    : null
  const isSingleDay = insights.firstDate === insights.lastDate

  const count = isSingleDay ? 1 : insights.spanDays
  const minutesPerInterruption = insights.minutesPerInterruption
  const noMinutesPerInterruption = minutesPerInterruption === null

  const statTileHint = noMinutesPerInterruption
    ? messages.none
    : fmt({
        template: messages.every,
        variables: {
          time: format.minutes(minutesPerInterruption),
        },
      })

  return (
    <StatGrid className="mb-8">
      <StatTile
        label={messages.time}
        value={format.minutes(minutes)}
        hint={[estimateItem, overtimeMinutesItem, extensionMinutesItem]
          .filter(Boolean)
          .join('; ')}
        warn={viewModel.overEstimate > 0}
      />
      <StatTile
        label={messages.sessions}
        value={String(insights.sessions)}
        hint={fmt({
          template: messages.average,
          variables: {
            time: format.minutes(insights.averageSession),
            longest: format.minutes(insights.longestSession),
          },
        })}
      />
      <StatTile
        label={messages.days}
        value={String(insights.days.length)}
        hint={format
          .plural(messages.span, count)
          .replace('{from}', dateShort({ isoDate: insights.firstDate }))
          .replace('{to}', dateShort({ isoDate: insights.lastDate }))}
      />
      <StatTile
        label={messages.interruptions}
        value={String(insights.gaps.length)}
        hint={statTileHint}
      />
    </StatGrid>
  )
}
