import { StatGrid, StatTile } from '#/components/ui/stats'
import { percentOf } from '#/shared/domain/numbers'
import { useFormat, useMessages } from '#/i18n/context'
import { fmt } from '#/i18n/format'
import { dayViewMessages } from '#/i18n/messages/day-view'
import type { DayViewModel } from '../../controllers/use-day'

export interface DayStatsProps {
  viewModel: DayViewModel
}

export interface JoinedProps {
  parts: Array<string | null>
}

/** Sumy dnia: praca (wobec celu), skupienie, spotkania i przerwy. */
export function DayStats(props: DayStatsProps) {
  const { viewModel } = props

  const messages = useMessages({ dictionary: dayViewMessages }).stats
  const format = useFormat()
  const { summary, target } = viewModel

  const joined = (props: JoinedProps) => {
    const { parts } = props

    return parts.filter(Boolean).join('; ') || undefined
  }

  const hasTarget = target > 0

  const targetItem = hasTarget
    ? fmt({
        template: messages.target,
        variables: {
          percent: percentOf({
            part: summary.minutes,
            total: target,
          }),
          target: format.minutes(target),
        },
      })
    : null
  const hasOvertimeMinutes = summary.overtimeMinutes > 0

  const overtimeMinutesItem = hasOvertimeMinutes
    ? fmt({
        template: messages.overtime,
        variables: {
          time: format.minutes(summary.overtimeMinutes),
        },
      })
    : null
  const hasLongestFocus = summary.longestFocus > 0

  const longestFocusItem = hasLongestFocus
    ? fmt({
        template: messages.longest,
        variables: {
          time: format.minutes(summary.longestFocus),
        },
      })
    : null
  const hasSwitches = summary.switches > 0

  const switchesItem = hasSwitches
    ? format.plural(messages.switches, summary.switches)
    : null
  const noBreaks = summary.breaks === 0

  const statTileHint = noBreaks
    ? messages.noBreaks
    : format.plural(messages.breakCount, summary.breaks)

  return (
    <StatGrid className="mb-6">
      <StatTile
        label={messages.worked}
        value={format.minutes(summary.minutes)}
        hint={joined({
          parts: [targetItem, overtimeMinutesItem],
        })}
      />
      <StatTile
        label={messages.focus}
        value={format.minutes(summary.focusMinutes)}
        hint={joined({
          parts: [longestFocusItem, switchesItem],
        })}
      />
      <StatTile
        label={messages.meetings}
        value={format.minutes(summary.meetingMinutes)}
        hint={format.plural(messages.meetingCount, summary.meetings)}
      />
      <StatTile
        label={messages.breaks}
        value={format.minutes(summary.breakMinutes)}
        hint={statTileHint}
      />
    </StatGrid>
  )
}
