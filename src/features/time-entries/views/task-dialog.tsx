import { selectable } from '#/shared/domain/archive'
import { notePlainText } from '#/shared/domain/markdown'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { CalendarDays, Pencil, Trash2 } from 'lucide-react'
import { Button } from '#/components/ui/button'
import { Badge, Field, Select, BadgeTone } from '#/components/ui/controls'
import {
  ConfirmDialog,
  Dialog,
  DialogContent,
  DialogSize,
} from '#/components/ui/dialog'
import { Input } from '#/components/ui/input'
import type { TaskRef, TimeEntry } from '#/features/time-entries/data/dto'
import type { TaskType } from '#/features/task-types/data/dto'
import {
  ENTRY_LIMITS,
  isUrl,
  parseDuration,
  EntryField,
} from '#/features/time-entries/domain/entries'
import { maxEstimate, maxPoints } from '#/features/tasks/domain/summary'
import { mutationFieldError } from '#/shared/data/mutations'
import { projectsQuery } from '#/features/projects/data/client/queries'
import { scaleQuery } from '#/features/story-points/data/client/queries'
import { taskTypesQuery } from '#/features/task-types/data/client/queries'
import { useFormat, useMessages } from '#/i18n/context'
import { fmt } from '#/i18n/format'
import { appMessages } from '#/i18n/messages/app'
import { entriesMessages } from '#/i18n/messages/entries'
import { taskSessionsQuery } from '../data/client/queries'
import { EntryForm } from './entry-form'
import {
  useRemoveSession,
  useUpdateTask,
} from '../controllers/use-task-editing'
import {
  WorkKind,
  FieldRequirement,
} from '#/features/task-types/domain/work-types'
import { QuickAddProject } from '#/features/projects/views/quick-add-project'

/** Błędy pól zadania widoczne po próbie zapisu (null = pole poprawne). */
interface TaskDialogErrors {
  title: string | null
  link: string | null
  storyPoints: string | null
  estimate: string | null
}

interface ShowProps {
  field: keyof TaskDialogErrors
}

export interface TaskDialogProps {
  task: TaskRef
  onClose: () => void
}

/**
 * Zadanie z raportu: wspólne dane (tytuł, link, projekt, SP) zmieniane we wszystkich
 * sesjach naraz oraz lista sesji z edycją czasu, usuwaniem i przejściem do dnia.
 */
export function TaskDialog(props: TaskDialogProps) {
  const { task, onClose } = props

  const messages = useMessages({ dictionary: entriesMessages })
  const app = useMessages({ dictionary: appMessages })
  const format = useFormat()
  // Po zmianie tytułu albo linku zadanie ma nowy „adres”: śledzimy go dalej.
  const [ref, setRef] = useState<TaskRef>(task)
  const type = (useQuery(taskTypesQuery).data ?? []).find(
    (taskType) => taskType.id === ref.taskTypeId,
  )
  const sessions = useQuery(taskSessionsQuery({ ref }))
  const list = sessions.data ?? []
  const total = list.reduce((sum, entry) => sum + entry.durationMinutes, 0)

  const dialogContentDescription = list.length
    ? `${ref.title}. ${fmt({
        template: messages.task.total,
        variables: {
          sessions: format.plural(messages.task.sessions, list.length),
          time: format.minutes(total),
        },
      })}`
    : ref.title
  const noList = list.length === 0

  const pendingView = sessions.isPending ? (
    <div aria-hidden className="h-48 animate-pulse rounded-lg bg-muted" />
  ) : noList ? (
    <p className="text-ink-soft">{messages.task.empty}</p>
  ) : (
    <div className="space-y-8">
      <TaskDetails
        key={`${ref.taskTypeId}|${ref.link ?? ''}|${ref.title}`}
        entries={list}
        type={type}
        onSaved={(saved) => {
          const latest = saved.at(-1)
          if (latest) {
            setRef({
              title: latest.title,
              link: latest.link,
              taskTypeId: latest.taskTypeId,
            })
          }
        }}
      />
      <Sessions entries={list} />
    </div>
  )

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        size={DialogSize.Lg}
        title={messages.task.title}
        description={dialogContentDescription}
        closeLabel={app.actions.close}
      >
        {pendingView}
      </DialogContent>
    </Dialog>
  )
}

export interface TaskDetailsProps {
  entries: Array<TimeEntry>
  type: TaskType | undefined
  onSaved: (saved: Array<TimeEntry>) => void
}

export function TaskDetails(props: TaskDetailsProps) {
  const { entries, type, onSaved } = props

  const messages = useMessages({ dictionary: entriesMessages })
  const format = useFormat()
  const latest = entries.at(-1)!
  const projects = selectable({
    items: useQuery(projectsQuery).data ?? [],
    currentId: latest.projectId,
  })
  const scale = useQuery(scaleQuery).data ?? []
  const storyPoints = maxPoints({ entries })
  const estimate = maxEstimate({ entries })
  const actual = entries.reduce(
    (sum, timeEntry) => sum + timeEntry.durationMinutes,
    0,
  )
  const noStoryPoints = storyPoints === null

  const storyPointsDraft = noStoryPoints ? '' : String(storyPoints)
  const noEstimate = estimate === null

  const estimateDraft = noEstimate ? '' : String(estimate)

  const [draft, setDraft] = useState({
    title: latest.title,
    link: latest.link ?? '',
    projectId: latest.projectId ?? '',
    storyPoints: storyPointsDraft,
    estimate: estimateDraft,
  })
  const [submitted, setSubmitted] = useState(false)
  const ref: TaskRef = {
    title: latest.title,
    link: latest.link,
    taskTypeId: latest.taskTypeId,
  }

  const save = useUpdateTask({
    task: ref,
    onSaved: (saved) => {
      setSubmitted(false)
      onSaved(saved)
    },
  })

  const spMode = type?.storyPointsRequirement ?? FieldRequirement.Optional
  const linkMode = type?.linkRequirement ?? FieldRequirement.Optional
  const isTitleBlank = !draft.title.trim()
  const isTitleTooLong = draft.title.trim().length > 200

  const title = isTitleBlank
    ? messages.issues.title.required
    : isTitleTooLong
      ? messages.issues.title.too_long
      : null
  const isLinkMissing =
    linkMode === FieldRequirement.Required && !draft.link.trim()
  const isLinkInvalid = draft.link.trim() && !isUrl({ value: draft.link })

  const link = isLinkMissing
    ? messages.issues.link.required
    : isLinkInvalid
      ? messages.issues.link.invalid_url
      : null
  const isRequiredSpModeAndEmpty =
    spMode === FieldRequirement.Required && draft.storyPoints === ''

  const storyPointsError = isRequiredSpModeAndEmpty
    ? messages.issues.storyPoints.required
    : null
  const isEstimateInvalid =
    draft.estimate.trim() &&
    !(
      (parseDuration({ raw: draft.estimate }) ?? 0) >= 1 &&
      (parseDuration({ raw: draft.estimate }) ?? 0) <= ENTRY_LIMITS.maxEstimate
    )

  const estimateError = isEstimateInvalid
    ? messages.issues.estimate.invalid
    : null

  const errors: TaskDialogErrors = {
    title,
    link,
    storyPoints: storyPointsError,
    estimate: estimateError,
  }
  const hasEstimate = draft.estimate.trim()

  const estimateMinutes = hasEstimate
    ? parseDuration({ raw: draft.estimate })
    : null

  const show = (props: ShowProps) => {
    const { field } = props

    const visibleError = submitted
      ? (errors[field] ?? mutationFieldError({ error: save.error, field }))
      : null

    return visibleError
  }

  const currentStoryPoints = noStoryPoints ? [] : [storyPoints]

  const points = [
    ...new Set([...scale.map((step) => step.points), ...currentStoryPoints]),
  ].sort((left, right) => left - right)

  const submit = (formEvent: FormEvent) => {
    formEvent.preventDefault()
    setSubmitted(true)
    const hasErrors = Object.values(errors).some(Boolean)
    if (hasErrors) {
      return
    }

    const isHiddenSpModeOrEmpty =
      spMode === FieldRequirement.Hidden || draft.storyPoints === ''

    const savedStoryPoints = isHiddenSpModeOrEmpty
      ? null
      : Number(draft.storyPoints)

    save.mutate({
      title: draft.title.trim(),
      link: draft.link.trim() || null,
      projectId: draft.projectId || null,
      storyPoints: savedStoryPoints,
      estimateMinutes,
    })
  }

  const fieldHint = estimateMinutes
    ? fmt({
        template: messages.task.estimateVs,
        variables: {
          actual: format.minutes(actual),
          estimate: format.minutes(estimateMinutes),
        },
      })
    : messages.form.estimateHint
  const saveLabel = save.isPending ? messages.form.saving : messages.task.save

  const isNotHiddenLinkMode = linkMode !== FieldRequirement.Hidden
  const isNotHiddenSpMode = spMode !== FieldRequirement.Hidden
  const isNotMeeting = type?.kind !== WorkKind.Meeting

  return (
    <section aria-labelledby="task-details">
      <h3 id="task-details" className="type-heading text-xl">
        {messages.task.details}
      </h3>
      <p className="mt-1 text-sm text-ink-soft">
        {format.plural(messages.task.applyAll, entries.length)}
      </p>
      <form noValidate onSubmit={submit} className="mt-4 space-y-5">
        <Field
          label={type?.titleLabel || messages.task.titleField}
          error={show({ field: EntryField.Title })}
        >
          {(fieldProps) => (
            <Input
              {...fieldProps}
              maxLength={200}
              value={draft.title}
              onChange={(event) =>
                setDraft({ ...draft, title: event.target.value })
              }
            />
          )}
        </Field>
        {isNotHiddenLinkMode && (
          <Field
            label={type?.linkLabel || messages.form.link}
            error={show({ field: EntryField.Link })}
          >
            {(fieldProps) => (
              <Input
                {...fieldProps}
                type="url"
                inputMode="url"
                placeholder="https://"
                spellCheck={false}
                value={draft.link}
                onChange={(event) =>
                  setDraft({ ...draft, link: event.target.value })
                }
              />
            )}
          </Field>
        )}
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={messages.form.project}>
            {(fieldProps) => (
              <div className="flex gap-2">
                <div className="min-w-0 flex-1">
                  <Select
                    {...fieldProps}
                    value={draft.projectId}
                    onChange={(event) =>
                      setDraft({ ...draft, projectId: event.target.value })
                    }
                  >
                    <option value="">{messages.form.noProject}</option>
                    {projects.map((archivable) => (
                      <option key={archivable.id} value={archivable.id}>
                        {archivable.name}
                      </option>
                    ))}
                  </Select>
                </div>
                <QuickAddProject
                  onCreated={(created) =>
                    setDraft((current) => ({
                      ...current,
                      projectId: created.id,
                    }))
                  }
                />
              </div>
            )}
          </Field>
          {isNotHiddenSpMode && (
            <Field
              label={messages.task.sp}
              error={show({ field: EntryField.StoryPoints })}
            >
              {(fieldProps) => {
                const isNotRequiredSpMode = spMode !== FieldRequirement.Required

                return (
                  <Select
                    {...fieldProps}
                    value={draft.storyPoints}
                    onChange={(event) =>
                      setDraft({ ...draft, storyPoints: event.target.value })
                    }
                  >
                    {isNotRequiredSpMode && (
                      <option value="">{messages.form.spNone}</option>
                    )}
                    {points.map((point) => (
                      <option key={point} value={point}>
                        {format.sp(point)}
                      </option>
                    ))}
                  </Select>
                )
              }}
            </Field>
          )}
          {isNotMeeting && (
            <Field
              label={messages.form.estimate}
              hint={fieldHint}
              error={show({ field: EntryField.Estimate })}
            >
              {(fieldProps) => (
                <Input
                  {...fieldProps}
                  inputMode="text"
                  autoComplete="off"
                  placeholder={messages.form.estimatePlaceholder}
                  value={draft.estimate}
                  onChange={(event) =>
                    setDraft({ ...draft, estimate: event.target.value })
                  }
                />
              )}
            </Field>
          )}
        </div>
        <Button
          type="submit"
          disabled={save.isPending}
          aria-busy={save.isPending}
        >
          {saveLabel}
        </Button>
      </form>
    </section>
  )
}

export interface SessionsProps {
  entries: Array<TimeEntry>
}

export interface DayLabelProps {
  entry: TimeEntry
}

export function Sessions(props: SessionsProps) {
  const { entries } = props

  const messages = useMessages({ dictionary: entriesMessages })
  const app = useMessages({ dictionary: appMessages })
  const format = useFormat()
  const [editing, setEditing] = useState<TimeEntry | null>(null)
  const [deleting, setDeleting] = useState<TimeEntry | null>(null)

  const dayLabel = (props: DayLabelProps) => {
    const { entry } = props

    return format.day(entry.workDate, { year: true })
  }

  const remove = useRemoveSession({ onRemoved: () => setDeleting(null) })

  const date = deleting ? dayLabel({ entry: deleting }) : ''

  return (
    <section aria-labelledby="task-sessions">
      <h3 id="task-sessions" className="type-heading text-xl">
        {messages.task.time}
      </h3>
      <p className="mt-1 text-sm text-ink-soft">{messages.task.timeHint}</p>
      <ol className="mt-4 divide-y divide-line rounded-xl border border-line">
        {[...entries].reverse().map((entry) => {
          const endTime = entry.endTime
          const startTime = entry.startTime
          const hasStartTimeAndHasEndTime = startTime && endTime

          const interval = hasStartTimeAndHasEndTime
            ? format.timeRange(startTime, endTime)
            : null
          const day = dayLabel({ entry })

          const extensionMinutes = entry.extensionMinutes
          const hasExtensionMinutes = extensionMinutes !== null
          const overtimeMinutes = entry.overtimeMinutes
          const hasOvertimeMinutes = overtimeMinutes !== null

          return (
            <li
              key={entry.id}
              className="grid gap-x-4 gap-y-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
            >
              <div className="min-w-0">
                <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="font-medium">{day}</span>
                  {interval && (
                    <span className="text-sm text-ink-soft tabular-nums">
                      {interval}
                    </span>
                  )}
                  <span className="text-sm font-semibold tabular-nums">
                    {format.minutes(entry.durationMinutes)}
                  </span>
                  {hasExtensionMinutes && (
                    <Badge tone={BadgeTone.Muted}>
                      {fmt({
                        template: messages.extension.badge,
                        variables: {
                          time: format.minutes(extensionMinutes),
                        },
                      })}
                    </Badge>
                  )}
                  {hasOvertimeMinutes && (
                    <Badge tone={BadgeTone.Muted}>
                      {fmt({
                        template: messages.form.overtime.badge,
                        variables: {
                          time: format.minutes(overtimeMinutes),
                        },
                      })}
                    </Badge>
                  )}
                </p>
                {entry.note && (
                  <p className="mt-1 line-clamp-2 text-sm whitespace-pre-line text-ink-soft">
                    {notePlainText({ text: entry.note })}
                  </p>
                )}
              </div>
              <div className="-ml-3 flex flex-wrap gap-1 sm:ml-0">
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={fmt({
                    template: messages.task.editSession,
                    variables: { date: day },
                  })}
                  onClick={() => setEditing(entry)}
                >
                  <Pencil aria-hidden className="size-4" />
                  {messages.task.edit}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={fmt({
                    template: messages.task.removeSession,
                    variables: { date: day },
                  })}
                  onClick={() => setDeleting(entry)}
                >
                  <Trash2 aria-hidden className="size-4" />
                  {messages.task.remove}
                </Button>
                <Link
                  to="/app"
                  search={{ date: entry.workDate }}
                  aria-label={fmt({
                    template: messages.task.openDayOf,
                    variables: { date: day },
                  })}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-sm font-medium hover:bg-muted"
                >
                  <CalendarDays aria-hidden className="size-4" />
                  {messages.task.openDay}
                </Link>
              </div>
            </li>
          )
        })}
      </ol>

      {editing && (
        <Dialog open onOpenChange={(open) => !open && setEditing(null)}>
          <DialogContent
            size={DialogSize.Lg}
            title={fmt({
              template: messages.task.editSession,
              variables: { date: dayLabel({ entry: editing }) },
            })}
            description={editing.title}
            closeLabel={app.actions.close}
            footer={
              <>
                <Button variant="outline" onClick={() => setEditing(null)}>
                  {app.actions.cancel}
                </Button>
                <Button type="submit" form="task-session-form">
                  {app.actions.save}
                </Button>
              </>
            }
          >
            <EntryForm
              formId="task-session-form"
              hideSubmit
              workDate={editing.workDate}
              entry={editing}
              onSaved={() => setEditing(null)}
            />
          </DialogContent>
        </Dialog>
      )}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={fmt({
          template: messages.task.deleteTitle,
          variables: {
            date,
          },
        })}
        description={messages.task.deleteText}
        confirmLabel={messages.task.remove}
        cancelLabel={app.actions.cancel}
        destructive
        busy={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
      />
    </section>
  )
}
