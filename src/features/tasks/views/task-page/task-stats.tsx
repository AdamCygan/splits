import { StatGrid, StatTile } from '#/components/ui/stats'
import { useFormat, useI18n, useMessages } from '#/i18n/context'
import { fmt, formatDate } from '#/i18n/format'
import { taskViewMessages } from '#/i18n/messages/task-view'
import type { TaskViewModel } from '../../controllers/use-task'

export interface TaskStatsProps {
  viewModel: TaskViewModel
}

/** Czas (wobec estymaty albo na SP), sesje, dni i przerwania w pracy nad zadaniem. */
export function TaskStats({ viewModel }: TaskStatsProps) {
  const messages = useMessages({ dictionary: taskViewMessages }).stats
  const format = useFormat()
  const { locale } = useI18n()
  const { insights, estimate, sp: storyPoints } = viewModel
  if (!insights) {
    return null
  }

  interface DateShortProps {
    isoDate: string
  }

  const dateShort = ({ isoDate }: DateShortProps) =>
    formatDate({
      locale,
      date: isoDate,
      options: { day: 'numeric', month: 'short' },
    })

  return (
    <StatGrid className="mb-8">
      <StatTile
        label={messages.time}
        value={format.minutes(insights.minutes)}
        hint={[
          estimate !== null
            ? fmt({
                template: messages.estimate,
                variables: {
                  estimate: format.minutes(estimate),
                  diff: format.delta(viewModel.overEstimate, messages),
                },
              })
            : storyPoints
              ? `${format.minutes(Math.round(insights.minutes / storyPoints))} / SP`
              : null,
          insights.overtimeMinutes > 0
            ? fmt({
                template: messages.extra,
                variables: {
                  overtime: format.minutes(insights.overtimeMinutes),
                },
              })
            : null,
          insights.extensionMinutes > 0
            ? fmt({
                template: messages.extension,
                variables: {
                  time: format.minutes(insights.extensionMinutes),
                },
              })
            : null,
        ]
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
          .plural(
            messages.span,
            insights.firstDate === insights.lastDate ? 1 : insights.spanDays,
          )
          .replace('{from}', dateShort({ isoDate: insights.firstDate }))
          .replace('{to}', dateShort({ isoDate: insights.lastDate }))}
      />
      <StatTile
        label={messages.interruptions}
        value={String(insights.gaps.length)}
        hint={
          insights.minutesPerInterruption === null
            ? messages.none
            : fmt({
                template: messages.every,
                variables: {
                  time: format.minutes(insights.minutesPerInterruption),
                },
              })
        }
      />
    </StatGrid>
  )
}
