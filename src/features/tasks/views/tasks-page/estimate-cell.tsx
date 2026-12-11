import { Check, TriangleAlert, Zap } from 'lucide-react'
import type { TaskRow } from '#/features/reports/domain/report'
import type { estimateOf } from '#/features/sprints/domain/sprint-stats'
import { useFormat, useMessages } from '#/i18n/context'
import { fmt } from '#/i18n/format'
import { panelMessages } from '#/i18n/messages/panel'
import { cn } from '#/lib/utils'
import {
  EstimateStatus,
  EstimateSource,
} from '#/features/sprints/domain/sprint-stats'

export interface EstimateCellProps {
  row: TaskRow
  estimate: ReturnType<typeof estimateOf>
}

/** Wycena słowami z ikoną; szczegóły (przedział SP albo własna estymata) w dymku. */
export function EstimateCell(props: EstimateCellProps) {
  const { row, estimate } = props

  const messages = useMessages({ dictionary: panelMessages }).tasks
  const format = useFormat()
  if (!estimate) {
    return (
      <p className="text-sm text-ink-faint">
        <span className="sr-only">{messages.columns.estimate}: </span>
        {messages.noEstimate}
      </p>
    )
  }

  const isEstimateSource = estimate.source === EstimateSource.Estimate

  const detail = isEstimateSource
    ? fmt({
        template: messages.ownEstimate,
        variables: {
          time: format.minutes(estimate.max),
          actual: format.minutes(row.minutes),
        },
      })
    : fmt({
        template: messages.range,
        variables: {
          sp: format.sp(row.storyPoints ?? 0),
          min: format.minutes(estimate.min),
          max: format.minutes(estimate.max),
        },
      })
  const isOver = estimate.status === EstimateStatus.Over
  const isUnder = estimate.status === EstimateStatus.Under

  const Icon = isOver ? TriangleAlert : isUnder ? Zap : Check
  const overClasses = isOver
    ? 'text-warn'
    : isUnder
      ? 'text-ok'
      : 'text-ink-soft'
  const overText = isOver
    ? fmt({
        template: messages.overShort,
        variables: { time: format.minutes(estimate.overBy) },
      })
    : messages.badge[estimate.status]

  return (
    <p
      title={detail}
      className={cn(
        'flex items-center gap-1.5 text-sm font-medium',
        overClasses,
      )}
    >
      <Icon aria-hidden className="size-4 shrink-0" />
      <span>
        <span className="sr-only">{messages.columns.estimate}: </span>
        {overText}
        <span className="sr-only">. {detail}</span>
      </span>
    </p>
  )
}
