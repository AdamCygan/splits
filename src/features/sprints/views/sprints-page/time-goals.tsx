import { ColorDot } from '#/components/ui/controls'
import type { TaskType } from '#/features/task-types/data/dto'
import { percentOf } from '#/shared/domain/numbers'
import type { GoalProgress } from '#/features/sprints/domain/sprint-stats'
import { useFormat, useMessages } from '#/i18n/context'
import { fmt } from '#/i18n/format'
import { panelMessages } from '#/i18n/messages/panel'
import { GoalPace } from '#/features/sprints/domain/sprint-stats'

export interface TimeGoalsProps {
  progress: ReadonlyArray<GoalProgress>
  types: ReadonlyArray<TaskType>
}

/**
 * Cele czasowe bieżącego sprintu: pasek postępu na rodzaj pracy, ile zostało
 * i czy tempo się zgadza (cel rozłożony równo na dni sprintu).
 */
export function TimeGoals(props: TimeGoalsProps) {
  const { progress, types } = props

  const messages = useMessages({ dictionary: panelMessages }).sprints.timeGoals
  const format = useFormat()

  return (
    <section aria-labelledby="sprint-time-goals" className="mt-6">
      <h3 id="sprint-time-goals" className="mb-3 font-semibold">
        {messages.title}
      </h3>
      <ul className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
        {progress.map((goalProgress) => {
          const type = types.find(
            (taskType) => taskType.id === goalProgress.taskTypeId,
          )
          const name = type?.name ?? '?'
          const ofGoal = fmt({
            template: messages.of,
            variables: {
              done: format.minutes(goalProgress.minutes),
              goal: format.minutes(goalProgress.goal),
            },
          })

          const isDone = goalProgress.status === GoalPace.Done
          const isMinutesOverGoal = goalProgress.minutes > goalProgress.goal
          const isOnTrack = goalProgress.status === GoalPace.OnTrack

          const paceText = isOnTrack
            ? messages.onTrack
            : fmt({
                template: messages.behind,
                variables: {
                  time: format.minutes(
                    goalProgress.expected - goalProgress.minutes,
                  ),
                },
              })

          const doneText = isDone
            ? isMinutesOverGoal
              ? fmt({
                  template: messages.over,
                  variables: {
                    time: format.minutes(
                      goalProgress.minutes - goalProgress.goal,
                    ),
                  },
                })
              : messages.done
            : `${fmt({ template: messages.left, variables: { time: format.minutes(goalProgress.left) } })}; ${
                paceText
              }`

          const isNotDone = goalProgress.status !== GoalPace.Done

          return (
            <li key={goalProgress.taskTypeId}>
              <p className="flex items-baseline justify-between gap-3 text-[0.9375rem]">
                <span className="flex min-w-0 items-center gap-2">
                  <ColorDot color={type?.color ?? 'var(--wt-custom)'} />
                  <span className="truncate font-medium">{name}</span>
                </span>
                <span className="shrink-0 tabular-nums">{ofGoal}</span>
              </p>
              <div
                role="progressbar"
                aria-label={fmt({
                  template: messages.label,
                  variables: { name },
                })}
                aria-valuemin={0}
                aria-valuemax={goalProgress.goal}
                aria-valuenow={Math.min(
                  goalProgress.minutes,
                  goalProgress.goal,
                )}
                aria-valuetext={ofGoal}
                className="relative mt-1.5 h-2.5 overflow-hidden rounded-full bg-muted"
              >
                <div
                  className="bar-grow h-full rounded-full"
                  style={{
                    width: `${percentOf({ part: goalProgress.minutes, total: goalProgress.goal, limit: true })}%`,
                    background: type?.color ?? 'var(--wt-custom)',
                  }}
                />
                {/* Gdzie powinno być przy równym tempie. */}
                {isNotDone && (
                  <span
                    aria-hidden
                    className="absolute inset-y-0 w-0.5 bg-ink"
                    style={{
                      left: `${Math.min(100, (goalProgress.expected / goalProgress.goal) * 100)}%`,
                    }}
                  />
                )}
              </div>
              <p className="mt-1 text-sm text-ink-soft">{doneText}</p>
            </li>
          )
        })}
      </ul>
      <p className="mt-3 text-xs text-ink-soft">{messages.paceHint}</p>
    </section>
  )
}
