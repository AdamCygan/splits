import { Check, TriangleAlert, Zap } from 'lucide-react'
import type { TaskRow } from '#/features/reports/domain/report'
import type { estimateOf } from '#/features/sprints/domain/sprint-stats'
import { useFormat, useMessages } from '#/i18n/context'
import { fmt } from '#/i18n/format'
import { panelMessages } from '#/i18n/messages/panel'
import { cn } from '#/lib/utils'
import { EstimateStatus } from '#/features/sprints/domain/sprint-stats'

export interface EstimateCellProps {
  row: TaskRow
  estimate: ReturnType<typeof estimateOf>
}

/** Wycena słowami z ikoną; szczegóły (przedział SP albo własna estymata) w dymku. */
export function EstimateCell({ row, estimate }: EstimateCellProps) {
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

  const detail =
    estimate.source === 'estimate'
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
  const Icon =
    estimate.status === EstimateStatus.Over
      ? TriangleAlert
      : estimate.status === EstimateStatus.Under
        ? Zap
        : Check

  return (
    <p
      title={detail}
      className={cn(
        'flex items-center gap-1.5 text-sm font-medium',
        estimate.status === EstimateStatus.Over
          ? 'text-warn'
          : estimate.status === EstimateStatus.Under
            ? 'text-ok'
            : 'text-ink-soft',
      )}
    >
      <Icon aria-hidden className="size-4 shrink-0" />
      <span>
        <span className="sr-only">{messages.columns.estimate}: </span>
        {estimate.status === EstimateStatus.Over
          ? fmt({
              template: messages.overShort,
              variables: { time: format.minutes(estimate.overBy) },
            })
          : messages.badge[estimate.status]}
        <span className="sr-only">. {detail}</span>
      </span>
    </p>
  )
}
