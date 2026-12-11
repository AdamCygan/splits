import type { TimeEntry } from '#/features/time-entries/data/dto'
import { CheckableNote } from '#/components/note/note-markdown'
import { Badge, ColorDot, BadgeTone } from '#/components/ui/controls'
import { Panel } from '#/components/ui/panel'
import { TaskLink } from '#/features/tasks/views/task-link'
import { useFormat, useMessages } from '#/i18n/context'
import { dayViewMessages } from '#/i18n/messages/day-view'
import type { DayViewModel } from '../../controllers/use-day'

export interface DayTasksProps {
  viewModel: DayViewModel
}

export interface WhenProps {
  timeEntry: Pick<TimeEntry, 'startTime' | 'endTime'>
}

/** Zadania dnia od najdłuższego: czas, sesje z godzinami, SP i notatki z tego dnia. */
export function DayTasks(props: DayTasksProps) {
  const { viewModel } = props

  const messages = useMessages({ dictionary: dayViewMessages }).tasks
  const format = useFormat()

  const when = (props: WhenProps) => {
    const { timeEntry } = props

    const endTime = timeEntry.endTime
    const startTime = timeEntry.startTime
    const hasStartTimeAndHasEndTime = startTime && endTime

    const timeRange = hasStartTimeAndHasEndTime
      ? format.timeRange(startTime, endTime)
      : null

    return timeRange
  }

  return (
    <Panel title={messages.title} lead={messages.lead}>
      <ul className="divide-y divide-line">
        {viewModel.summary.tasks.map((row) => {
          const type = viewModel.typeOf(row.taskTypeId)
          const project = viewModel.projectOf(row.projectId)
          const sessions = viewModel.sessionsOf(row.key)

          const storyPoints = row.storyPoints
          const hasStoryPoints = storyPoints !== null

          return (
            <li key={row.key} className="py-4 first:pt-0 last:pb-0">
              <div className="flex items-start gap-3">
                <ColorDot
                  className="mt-1.5"
                  color={viewModel.colorOf(row.taskTypeId)}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <h3 className="min-w-0 font-semibold break-words">
                      <TaskLink task={row}>{row.title}</TaskLink>
                    </h3>
                    <span className="font-semibold tabular-nums">
                      {format.minutes(row.minutes)}
                    </span>
                  </div>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-soft">
                    <span>{type?.name}</span>
                    {hasStoryPoints && (
                      <>
                        <span aria-hidden>·</span>
                        <span>{format.sp(storyPoints)}</span>
                      </>
                    )}
                    <span aria-hidden>·</span>
                    <span className="tabular-nums">
                      {format.plural(messages.sessions, row.sessions)}:{' '}
                      {sessions
                        .map(
                          (timeEntry) =>
                            when({ timeEntry }) ?? messages.untimed,
                        )
                        .join(', ')}
                    </span>
                    {project && (
                      <Badge tone={BadgeTone.Muted}>
                        {project.key ?? project.name}
                      </Badge>
                    )}
                  </p>
                  {sessions.map((timeEntry) => (
                    <div key={timeEntry.id} className="contents">
                      {timeEntry.note && (
                        <div className="mt-2 rounded-lg bg-muted/60 px-3 py-2">
                          {/* Godziny sesji, w której powstała notatka. */}
                          <p className="mb-1 text-xs text-ink-soft tabular-nums">
                            {format.session(
                              timeEntry.startTime,
                              timeEntry.endTime,
                              timeEntry.durationMinutes,
                            )}
                          </p>
                          <CheckableNote
                            text={timeEntry.note}
                            headingLevel={4}
                            onSave={(note) =>
                              viewModel.saveNote(timeEntry.id, note)
                            }
                          />
                        </div>
                      )}
                      {timeEntry.overtimeNote && (
                        <p className="mt-2 text-sm">
                          <span className="font-medium">
                            {messages.overtime}:{' '}
                          </span>
                          {timeEntry.overtimeNote}
                        </p>
                      )}
                      {timeEntry.extensionNote && (
                        <p className="mt-2 text-sm">
                          <span className="font-medium">
                            {messages.extension}:{' '}
                          </span>
                          {timeEntry.extensionNote}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </li>
          )
        })}
      </ul>
    </Panel>
  )
}
