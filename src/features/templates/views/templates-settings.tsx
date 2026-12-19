import { useState } from 'react'
import type { FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { selectable } from '#/shared/domain/archive'
import { Button } from '#/components/ui/button'
import { ColorDot, Field, Select } from '#/components/ui/controls'
import { ConfirmDialog, Dialog, DialogContent } from '#/components/ui/dialog'
import { Input } from '#/components/ui/input'
import type { QuickTemplate } from '#/features/templates/data/dto'
import { LIMITS } from '#/features/task-types/domain/rules'
import { scheduleRuns } from '#/features/templates/domain/schedule'
import { useFormat, useI18n, useMessages } from '#/i18n/context'
import { fmt, weekdayNames, WeekdayStyle } from '#/i18n/format'
import { appMessages } from '#/i18n/messages/app'
import { settingsMessages } from '#/i18n/messages/settings'
import { mutationFieldError } from '#/shared/data/mutations'
import { projectsQuery } from '#/features/projects/data/client/queries'
import { scaleQuery } from '#/features/story-points/data/client/queries'
import { settingsQuery } from '#/features/settings/data/client/queries'
import { taskTypesQuery } from '#/features/task-types/data/client/queries'
import { templatesQuery } from '../data/client/queries'
import { ScheduleFields } from './template-schedule'
import {
  scheduleDraft,
  scheduleErrors,
  scheduleFromDraft,
} from '../domain/schedule-draft'
import {
  QueryView,
  ReorderButtons,
  SectionHeader,
  SettingsCard,
  useAnnouncer,
} from '#/features/settings/views/ui'
import { move } from '#/shared/domain/move'
import { Kbd, KbdVariant } from '#/components/ui/kbd'
import { PlanLimit } from '#/features/billing/views/plan-limit'
import { billingMessages } from '#/i18n/messages/billing'
import { useSaveTemplate, useTemplates } from '../controllers/use-templates'
import { FieldRequirement } from '#/features/task-types/domain/work-types'
import { EditTarget } from '#/shared/domain/edit-target'
import { QuickAddProject } from '#/features/projects/views/quick-add-project'

/** Wartość pola „Projekt” dla szablonu, w którym projekt wybiera się przy użyciu. */
const ANY = '__any'

export interface DescribeScheduleProps {
  schedule: QuickTemplate['schedule']
}

export function TemplateSettings() {
  const messages = useMessages({ dictionary: settingsMessages }).templates
  const app = useMessages({ dictionary: appMessages })
  const format = useFormat()
  const types = useQuery(taskTypesQuery).data ?? []
  const projects = useQuery(projectsQuery).data ?? []
  const limits = useMessages({ dictionary: billingMessages }).limits
  const [editing, setEditing] = useState<QuickTemplate | EditTarget.New | null>(
    null,
  )
  const [deleting, setDeleting] = useState<QuickTemplate | null>(null)
  const [announcer, announce] = useAnnouncer()
  const { locale } = useI18n()
  const weekStartsOn = useQuery(settingsQuery).data?.weekStartsOn ?? 1
  const shortDays = weekdayNames({ locale, style: WeekdayStyle.Short })

  /** „pn 10:00, wt–pt 9:30” */
  const describeSchedule = (props: DescribeScheduleProps) => {
    const { schedule } = props

    return scheduleRuns({ schedule, weekStartsOn })
      .map((scheduleRun) => {
        const isDayRange = scheduleRun.to !== scheduleRun.from

        const rangeEnd = isDayRange ? `–${shortDays[scheduleRun.to]}` : ''

        return `${shortDays[scheduleRun.from]}${rangeEnd} ${format.time(scheduleRun.time)}`
      })
      .join(', ')
  }

  const { reorder, remove, atLimit } = useTemplates({
    onRemoved: () => setDeleting(null),
  })

  const buttonAriaDescribedby = atLimit ? 'template-limit' : undefined
  const isNewEditing = editing === EditTarget.New

  const templateDialogTemplate = isNewEditing ? null : editing

  return (
    <div>
      <SectionHeader title={messages.title} lead={messages.lead} />
      {announcer}
      <SettingsCard
        title={messages.title}
        actions={
          <Button
            onClick={() => setEditing(EditTarget.New)}
            disabled={atLimit}
            aria-describedby={buttonAriaDescribedby}
          >
            <Plus aria-hidden className="size-4" />
            {messages.add}
          </Button>
        }
      >
        {atLimit && (
          <PlanLimit id="template-limit">{limits.templates}</PlanLimit>
        )}
        <QueryView query={templatesQuery}>
          {(templates) => {
            const noTemplates = templates.length === 0

            const templatesView = noTemplates ? (
              <p className="text-ink-soft">{messages.empty}</p>
            ) : (
              <ol className="divide-y divide-line">
                {templates.map((template, index) => {
                  const type = types.find(
                    (workType) => workType.id === template.taskTypeId,
                  )
                  const project = projects.find(
                    (candidate) => candidate.id === template.projectId,
                  )
                  const duration = template.defaultDurationMinutes
                    ? format.minutes(template.defaultDurationMinutes)
                    : '—'

                  const templateStoryPoints = template.storyPoints
                  const hasStoryPoints = templateStoryPoints !== null
                  const hasSchedule = template.schedule.length > 0

                  const hotkeyView = template.hotkey ? (
                    <Kbd variant={KbdVariant.Key}>
                      {fmt({
                        template: messages.shortcut,
                        variables: { n: template.hotkey },
                      })}
                    </Kbd>
                  ) : (
                    <span className="text-xs text-ink-soft">
                      {messages.noShortcut}
                    </span>
                  )
                  const askProjectView = template.askProject ? (
                    <>, {messages.anyProject}</>
                  ) : (
                    project && <>, {project.name}</>
                  )

                  return (
                    <li
                      key={template.id}
                      className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1 py-3 sm:grid-cols-[auto_minmax(0,1fr)_auto]"
                    >
                      <ReorderButtons
                        index={index}
                        total={templates.length}
                        itemName={template.label}
                        onMove={(from, to) => {
                          reorder.mutate(
                            move({ list: templates, from, to }).map(
                              (listedTemplate) => listedTemplate.id,
                            ),
                          )
                          announce(
                            fmt({
                              template: messages.moved,
                              variables: {
                                name: template.label,
                                position: to + 1,
                                total: templates.length,
                              },
                            }),
                          )
                        }}
                      />
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="w-16 shrink-0">{hotkeyView}</span>
                        {type && (
                          <ColorDot color={type.color} className="shrink-0" />
                        )}
                        <div className="min-w-0 flex-1">
                          <h3 className="font-semibold">{template.label}</h3>
                          <p className="truncate text-sm text-ink-soft">
                            {fmt({
                              template: messages.summary,
                              variables: {
                                type: type?.name ?? '—',
                                duration,
                              },
                            })}
                            {hasStoryPoints && (
                              <>, {format.sp(templateStoryPoints)}</>
                            )}
                            {askProjectView}, “{template.title}”
                          </p>
                          {hasSchedule && (
                            <p className="text-sm text-ink-soft">
                              {fmt({
                                template: messages.schedule.summary,
                                variables: {
                                  when: describeSchedule({
                                    schedule: template.schedule,
                                  }),
                                },
                              })}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="col-start-2 -ml-3 flex gap-1 sm:col-start-3 sm:row-start-1 sm:ml-0">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setEditing(template)}
                        >
                          <Pencil aria-hidden className="size-4" />
                          {app.actions.edit}
                          <span className="sr-only">: {template.label}</span>
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setDeleting(template)}
                        >
                          <Trash2 aria-hidden className="size-4" />
                          {app.actions.delete}
                          <span className="sr-only">: {template.label}</span>
                        </Button>
                      </div>
                    </li>
                  )
                })}
              </ol>
            )

            return templatesView
          }}
        </QueryView>
      </SettingsCard>

      {editing && (
        <TemplateDialog
          template={templateDialogTemplate}
          onClose={() => setEditing(null)}
        />
      )}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={fmt({
          template: messages.deleteTitle,
          variables: { name: deleting?.label ?? '' },
        })}
        description={messages.deleteText}
        confirmLabel={app.actions.delete}
        cancelLabel={app.actions.cancel}
        destructive
        busy={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
      />
    </div>
  )
}

interface TemplateDialogProps {
  template: QuickTemplate | null
  onClose: () => void
}

interface ShowProps {
  error: string | null
}

function TemplateDialog(props: TemplateDialogProps) {
  const { template, onClose } = props

  const messages = useMessages({ dictionary: settingsMessages }).templates
  const app = useMessages({ dictionary: appMessages })
  const format = useFormat()
  const types = selectable({
    items: useQuery(taskTypesQuery).data ?? [],
    currentId: template?.taskTypeId,
  })
  const projects = selectable({
    items: useQuery(projectsQuery).data ?? [],
    currentId: template?.projectId,
  })
  const scale = useQuery(scaleQuery).data ?? []
  const others = (useQuery(templatesQuery).data ?? []).filter(
    (otherTemplate) => otherTemplate.id !== template?.id,
  )

  const projectId = template?.askProject ? ANY : (template?.projectId ?? '')

  const [draft, setDraft] = useState({
    label: template?.label ?? '',
    taskTypeId: template?.taskTypeId ?? types[0]?.id ?? '',
    title: template?.title ?? '',
    duration: template?.defaultDurationMinutes?.toString() ?? '',
    storyPoints: template?.storyPoints?.toString() ?? '',
    projectId,
    hotkey: template?.hotkey?.toString() ?? '',
  })
  const [schedule, setSchedule] = useState(() =>
    scheduleDraft({ schedule: template?.schedule ?? [] }),
  )
  const weekStartsOn = useQuery(settingsQuery).data?.weekStartsOn ?? 1
  const [submitted, setSubmitted] = useState(false)

  const save = useSaveTemplate({ template, onSaved: onClose })

  const isEmpty = draft.duration.trim() === ''

  const duration = isEmpty ? null : Number(draft.duration)
  const isLabelValid =
    draft.label.trim() && draft.label.length <= LIMITS.templateLabel

  const label = isLabelValid ? null : messages.labelError
  const isTitleValid =
    draft.title.trim() && draft.title.length <= LIMITS.templateTitle

  const title = isTitleValid ? null : messages.titleError
  const isDurationValid =
    duration === null ||
    (Number.isInteger(duration) &&
      duration >= LIMITS.templateDuration.min &&
      duration <= LIMITS.templateDuration.max)

  const durationError = isDurationValid ? null : messages.durationError

  const errors = {
    label,
    title,
    duration: durationError,
  }
  const scheduleIssues = scheduleErrors({
    draft: schedule,
    scheduleErrorMessages: messages.schedule,
  })
  const hasEnabledAndNoDuration = schedule.enabled && duration === null

  const durationMissing = hasEnabledAndNoDuration
    ? messages.schedule.durationNeeded
    : null
  const invalid =
    Object.values(errors).some(Boolean) ||
    !draft.taskTypeId ||
    !!durationMissing ||
    !!scheduleIssues.days ||
    !!scheduleIssues.time ||
    Object.keys(scheduleIssues.dayTimes).length > 0
  const selectedType = types.find(
    (archivable) => archivable.id === draft.taskTypeId,
  )

  const show = (props: ShowProps) => {
    const { error } = props

    const visibleError = submitted ? error : null

    return visibleError
  }

  const onSubmit = (formEvent: FormEvent) => {
    formEvent.preventDefault()
    setSubmitted(true)

    if (invalid) {
      return
    }

    const skipsStoryPoints =
      draft.storyPoints === '' ||
      selectedType?.storyPointsRequirement === FieldRequirement.Hidden

    const storyPoints = skipsStoryPoints ? null : Number(draft.storyPoints)
    const asksProject = draft.projectId === ANY

    const savedProjectId = asksProject ? null : draft.projectId || null
    const noHotkey = draft.hotkey === ''

    const hotkey = noHotkey ? null : Number(draft.hotkey)

    save.mutate({
      label: draft.label.trim(),
      taskTypeId: draft.taskTypeId,
      title: draft.title.trim(),
      defaultDurationMinutes: duration,
      storyPoints,
      projectId: savedProjectId,
      askProject: draft.projectId === ANY,
      hotkey,
      schedule: scheduleFromDraft({ draft: schedule }),
    })
  }

  const dialogContentTitle = template
    ? fmt({
        template: messages.dialog.editTitle,
        variables: { name: template.label },
      })
    : messages.dialog.addTitle
  const pendingText = save.isPending
    ? app.actions.saving
    : template
      ? app.actions.save
      : messages.add
  const asksForProject = draft.projectId === ANY

  const fieldHint = asksForProject ? messages.fields.anyProjectHint : undefined
  const fieldError = submitted
    ? mutationFieldError({ error: save.error, field: 'hotkey' })
    : null
  const scheduleFieldsErrors = submitted ? scheduleIssues : null
  const scheduleFieldsDurationMissing = submitted ? durationMissing : null

  const isNotHiddenStoryPointsRequirement =
    selectedType?.storyPointsRequirement !== FieldRequirement.Hidden

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        title={dialogContentTitle}
        description={messages.dialog.description}
        closeLabel={app.actions.close}
        footer={
          <>
            <Button variant="outline" onClick={onClose}>
              {app.actions.cancel}
            </Button>
            <Button
              type="submit"
              form="template-form"
              disabled={save.isPending}
              aria-busy={save.isPending}
            >
              {pendingText}
            </Button>
          </>
        }
      >
        <form
          id="template-form"
          noValidate
          onSubmit={onSubmit}
          className="space-y-5"
        >
          <div className="grid gap-5 sm:grid-cols-2">
            <Field
              label={messages.fields.label}
              hint={messages.fields.labelHint}
              error={show({ error: errors.label })}
            >
              {(fieldProps) => (
                <Input
                  {...fieldProps}
                  autoFocus
                  maxLength={LIMITS.templateLabel}
                  value={draft.label}
                  onChange={(event) =>
                    setDraft({ ...draft, label: event.target.value })
                  }
                />
              )}
            </Field>
            <Field label={messages.fields.type}>
              {(fieldProps) => (
                <Select
                  {...fieldProps}
                  value={draft.taskTypeId}
                  onChange={(event) =>
                    setDraft({ ...draft, taskTypeId: event.target.value })
                  }
                >
                  {types.map((type) => (
                    <option key={type.id} value={type.id}>
                      {type.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </div>
          <Field
            label={messages.fields.title}
            error={show({ error: errors.title })}
          >
            {(fieldProps) => (
              <Input
                {...fieldProps}
                maxLength={LIMITS.templateTitle}
                value={draft.title}
                onChange={(event) =>
                  setDraft({ ...draft, title: event.target.value })
                }
              />
            )}
          </Field>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field
              label={messages.fields.duration}
              hint={messages.fields.durationHint}
              error={show({ error: errors.duration ?? durationMissing })}
            >
              {(fieldProps) => (
                <Input
                  {...fieldProps}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={720}
                  step={5}
                  value={draft.duration}
                  onChange={(event) =>
                    setDraft({ ...draft, duration: event.target.value })
                  }
                />
              )}
            </Field>
            {isNotHiddenStoryPointsRequirement && (
              <Field label={messages.fields.sp}>
                {(fieldProps) => {
                  const defaultStoryPoints = selectedType?.defaultStoryPoints
                  const hasDefaultStoryPoints = defaultStoryPoints != null

                  const storyPointsLabel = hasDefaultStoryPoints
                    ? format.sp(defaultStoryPoints)
                    : messages.fields.spNone

                  return (
                    <Select
                      {...fieldProps}
                      value={draft.storyPoints}
                      onChange={(event) =>
                        setDraft({ ...draft, storyPoints: event.target.value })
                      }
                    >
                      <option value="">
                        {fmt({
                          template: messages.fields.spDefault,
                          variables: {
                            sp: storyPointsLabel,
                          },
                        })}
                      </option>
                      {scale.map((step) => (
                        <option key={step.points} value={step.points}>
                          {format.sp(step.points)}
                        </option>
                      ))}
                    </Select>
                  )
                }}
              </Field>
            )}
            <Field label={messages.fields.project} hint={fieldHint}>
              {(fieldProps) => {
                const showsProjectChoice =
                  projects.length > 1 || draft.projectId === ANY

                return (
                  <div className="flex gap-2">
                    <div className="min-w-0 flex-1">
                      <Select
                        {...fieldProps}
                        value={draft.projectId}
                        onChange={(event) =>
                          setDraft({ ...draft, projectId: event.target.value })
                        }
                      >
                        <option value="">{messages.fields.noProject}</option>
                        {showsProjectChoice && (
                          <option value={ANY}>
                            {messages.fields.anyProject}
                          </option>
                        )}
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
                )
              }}
            </Field>
            <Field label={messages.fields.hotkey} error={fieldError}>
              {(fieldProps) => (
                <Select
                  {...fieldProps}
                  value={draft.hotkey}
                  onChange={(event) =>
                    setDraft({ ...draft, hotkey: event.target.value })
                  }
                >
                  <option value="">{messages.noShortcut}</option>
                  {Array.from({ length: 9 }, (_unused, index) => index + 1).map(
                    (part) => {
                      const taken = others.find(
                        (other) => other.hotkey === part,
                      )

                      const takenText = taken
                        ? fmt({
                            template: messages.usedBy,
                            variables: {
                              n: part,
                              label: taken.label,
                            },
                          })
                        : fmt({
                            template: messages.shortcut,
                            variables: { n: part },
                          })

                      return (
                        <option
                          key={part}
                          value={part}
                          disabled={Boolean(taken)}
                        >
                          {takenText}
                        </option>
                      )
                    },
                  )}
                </Select>
              )}
            </Field>
          </div>
          <ScheduleFields
            value={schedule}
            onChange={setSchedule}
            weekStartsOn={weekStartsOn}
            errors={scheduleFieldsErrors}
            durationMissing={scheduleFieldsDurationMissing}
          />
        </form>
      </DialogContent>
    </Dialog>
  )
}
