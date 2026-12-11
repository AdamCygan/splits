import {
  useRemoveSprint,
  useSaveCadence,
  useSaveSprint,
} from '../controllers/use-sprint-settings'
import { cadenceQuery, sprintsQuery } from '../data/client/queries'
import { PRESETS, toDraft, LengthChoice } from '../domain/cadence-draft'
import { goalDrafts, goalsFromDrafts } from '../domain/time-goals'
import { TimeGoalsField } from './sprint-time-goals'
import { useQuery } from '@tanstack/react-query'
import { Button } from '#/components/ui/button'
import {
  Badge,
  Field,
  Switch,
  Textarea,
  BadgeTone,
} from '#/components/ui/controls'
import { ConfirmDialog, Dialog, DialogContent } from '#/components/ui/dialog'
import { Input } from '#/components/ui/input'
import { Segmented } from '#/components/ui/segmented'
import { settingsQuery } from '#/features/settings/data/client/queries'
import {
  QueryView,
  SaveBar,
  SectionHeader,
  SettingsCard,
} from '#/features/settings/views/ui'
import type { Sprint, SprintCadence } from '#/features/sprints/data/dto'
import {
  previewCadence,
  sprintPhase,
  sprintWorkingDays,
  SprintPhase,
} from '#/features/sprints/domain/sprints'
import { taskTypesQuery } from '#/features/task-types/data/client/queries'
import { LIMITS } from '#/features/task-types/domain/rules'
import { useFormat, useI18n, useMessages } from '#/i18n/context'
import { fmt, formatDateRange } from '#/i18n/format'
import { appMessages } from '#/i18n/messages/app'
import { settingsMessages } from '#/i18n/messages/settings'
import { mutationFieldError } from '#/shared/data/mutations'
import { isValidDate, todayIn } from '#/shared/domain/dates'
import { CalendarPlus, Pencil, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { EditTarget } from '#/shared/domain/edit-target'

export function SprintSettings() {
  const messages = useMessages({ dictionary: settingsMessages })

  return (
    <div className="space-y-6">
      <SectionHeader
        title={messages.sections.sprints.title}
        lead={messages.sprints.scheduleLead}
      />
      <QueryView query={cadenceQuery} skeletonRows={4}>
        {(cadence) => <ScheduleCard cadence={cadence} />}
      </QueryView>
      <SprintList />
    </div>
  )
}

interface ScheduleCardProps {
  cadence: SprintCadence | null
}

interface ShowProps {
  error: string | null
}

function ScheduleCard(props: ScheduleCardProps) {
  const { cadence } = props

  const messages = useMessages({ dictionary: settingsMessages }).sprints
  const app = useMessages({ dictionary: appMessages })
  const { locale } = useI18n()
  const format = useFormat()
  const settings = useQuery(settingsQuery).data
  const [editing, setEditing] = useState(cadence !== null)
  const [draft, setDraft] = useState(() =>
    toDraft({ cadence, defaultPattern: 'Sprint {n}' }),
  )
  const [submitted, setSubmitted] = useState(false)
  const [confirmOff, setConfirmOff] = useState(false)

  useEffect(() => {
    setDraft(toDraft({ cadence, defaultPattern: 'Sprint {n}' }))
    setEditing(cadence !== null)
  }, [cadence])

  const save = useSaveCadence()

  const isCustomLength = draft.length === LengthChoice.Custom

  const lengthDays = isCustomLength
    ? Number(draft.customDays)
    : Number(draft.length)
  const isLengthValid =
    Number.isInteger(lengthDays) &&
    lengthDays >= LIMITS.sprintLengthDays.min &&
    lengthDays <= LIMITS.sprintLengthDays.max

  const lengthError = isLengthValid ? null : messages.customDaysError
  const isAnchorValid = isValidDate({ value: draft.anchorDate })

  const anchor = isAnchorValid ? null : messages.dateError
  const isPatternValid =
    draft.namePattern.trim() && draft.namePattern.length <= LIMITS.sprintName

  const pattern = isPatternValid ? null : messages.patternError

  const errors = {
    length: lengthError,
    anchor,
    pattern,
  }
  const valid = !errors.length && !errors.anchor && !errors.pattern
  const next: SprintCadence = {
    lengthDays,
    anchorDate: draft.anchorDate,
    namePattern: draft.namePattern.trim(),
    autoCreate: draft.autoCreate,
  }
  const noCadence = cadence === null

  const dirty = noCadence
    ? editing
    : JSON.stringify(next) !== JSON.stringify(cadence)
  const preview = valid
    ? previewCadence({
        cadence: next,
        today: todayIn({ timeZone: settings?.timezone }),
      })
    : []

  const show = (props: ShowProps) => {
    const { error } = props

    const visibleError = submitted ? error : null

    return visibleError
  }

  const onSubmit = (formEvent: FormEvent) => {
    formEvent.preventDefault()
    setSubmitted(true)

    if (valid) {
      save.mutate(next)
    }
  }

  if (!editing) {
    return (
      <SettingsCard title={messages.scheduleTitle}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="text-ink-soft">{messages.noSchedule}</p>
          <Button onClick={() => setEditing(true)}>{messages.setUp}</Button>
        </div>
      </SettingsCard>
    )
  }

  const settingsCardActions = cadence ? (
    <Button type="button" variant="ghost" onClick={() => setConfirmOff(true)}>
      {messages.turnOff}
    </Button>
  ) : null
  const noPreview = preview.length === 0

  const previewView = noPreview ? (
    <p className="text-sm text-ink-soft">{messages.previewEmpty}</p>
  ) : (
    <ol className="space-y-3" aria-live="polite">
      {preview.map((sprint) => (
        <li key={sprint.number} className="text-sm">
          <p className="font-semibold">{sprint.name}</p>
          <p className="text-ink-soft">
            {formatDateRange({
              locale,
              from: sprint.startsOn,
              to: sprint.endsOn,
            })}
            {settings && (
              <>
                ,{' '}
                {format.plural(
                  messages.workingDays,
                  sprintWorkingDays({
                    sprint,
                    workingDays: settings.workingDays,
                  }),
                )}
              </>
            )}
          </p>
        </li>
      ))}
    </ol>
  )

  return (
    <form noValidate onSubmit={onSubmit}>
      <SettingsCard
        title={messages.scheduleTitle}
        actions={settingsCardActions}
      >
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,18rem)]">
          <div className="space-y-6">
            <Switch
              label={messages.auto}
              description={messages.autoHint}
              checked={draft.autoCreate}
              onCheckedChange={(isChecked) =>
                setDraft({ ...draft, autoCreate: isChecked })
              }
            />
            <Segmented
              label={messages.length}
              value={draft.length}
              onChange={(length) => setDraft({ ...draft, length })}
              options={[
                ...PRESETS.map((preset) => ({
                  value: String(preset) as LengthChoice,
                  label: messages.lengths[preset],
                })),
                {
                  value: LengthChoice.Custom,
                  label: messages.lengths.custom,
                },
              ]}
            />
            {isCustomLength && (
              <Field
                label={messages.customDays}
                error={show({ error: errors.length })}
              >
                {(fieldProps) => (
                  <Input
                    {...fieldProps}
                    type="number"
                    min={1}
                    max={56}
                    inputMode="numeric"
                    className="max-w-32"
                    value={draft.customDays}
                    onChange={(event) =>
                      setDraft({ ...draft, customDays: event.target.value })
                    }
                  />
                )}
              </Field>
            )}
            <div className="grid gap-6 sm:grid-cols-2">
              <Field
                label={messages.anchor}
                hint={messages.anchorHint}
                error={show({ error: errors.anchor })}
              >
                {(fieldProps) => (
                  <Input
                    {...fieldProps}
                    type="date"
                    value={draft.anchorDate}
                    onChange={(event) =>
                      setDraft({ ...draft, anchorDate: event.target.value })
                    }
                  />
                )}
              </Field>
              <Field
                label={messages.pattern}
                hint={messages.patternHint}
                error={show({ error: errors.pattern })}
              >
                {(fieldProps) => (
                  <Input
                    {...fieldProps}
                    maxLength={LIMITS.sprintName}
                    value={draft.namePattern}
                    onChange={(event) =>
                      setDraft({ ...draft, namePattern: event.target.value })
                    }
                  />
                )}
              </Field>
            </div>
          </div>

          <div
            aria-labelledby="sprint-preview-title"
            role="region"
            className="rounded-xl bg-muted/60 p-4"
          >
            <h3
              id="sprint-preview-title"
              className="mb-3 text-sm font-semibold"
            >
              {messages.preview}
            </h3>
            {previewView}
          </div>
        </div>
      </SettingsCard>
      <SaveBar
        dirty={dirty}
        saving={save.isPending}
        saveLabel={messages.saveSchedule}
        onDiscard={() => {
          setDraft(toDraft({ cadence, defaultPattern: 'Sprint {n}' }))
          setSubmitted(false)

          if (!cadence) {
            setEditing(false)
          }
        }}
      />
      <ConfirmDialog
        open={confirmOff}
        onOpenChange={setConfirmOff}
        title={messages.turnOffTitle}
        description={messages.turnOffText}
        confirmLabel={messages.turnOff}
        cancelLabel={app.actions.cancel}
        busy={save.isPending}
        onConfirm={() =>
          save.mutate(null, { onSuccess: () => setConfirmOff(false) })
        }
      />
    </form>
  )
}

// ---------------------------------------------------------------- lista sprintów

interface TypeNameProps {
  id: string
}

function SprintList() {
  const messages = useMessages({ dictionary: settingsMessages }).sprints
  const app = useMessages({ dictionary: appMessages })
  const { locale } = useI18n()
  const format = useFormat()
  const taskTypes = useQuery(taskTypesQuery).data ?? []

  const typeName = (props: TypeNameProps) => {
    const { id } = props

    return taskTypes.find((taskType) => taskType.id === id)?.name ?? '?'
  }

  const settings = useQuery(settingsQuery).data
  const [showPast, setShowPast] = useState(false)
  const [editing, setEditing] = useState<Sprint | EditTarget.New | null>(null)
  const [deleting, setDeleting] = useState<Sprint | null>(null)
  const today = todayIn({ timeZone: settings?.timezone })

  const remove = useRemoveSprint({ onRemoved: () => setDeleting(null) })

  const isNewEditing = editing === EditTarget.New

  const sprintDialogSprint = isNewEditing ? null : editing

  return (
    <SettingsCard
      title={messages.listTitle}
      lead={messages.listLead}
      actions={
        <Button onClick={() => setEditing(EditTarget.New)}>
          <CalendarPlus aria-hidden className="size-4" />
          {messages.add}
        </Button>
      }
    >
      <QueryView query={sprintsQuery}>
        {(sprints) => {
          const past = sprints.filter(
            (sprint) => sprintPhase({ sprint, today }) === SprintPhase.Past,
          )
          const visible = showPast
            ? sprints
            : sprints.filter(
                (sprint) => sprintPhase({ sprint, today }) !== SprintPhase.Past,
              )
          const hasNoSprints = sprints.length === 0
          if (hasNoSprints) {
            return <p className="text-ink-soft">{messages.empty}</p>
          }

          const showPastText = showPast
            ? messages.hidePast
            : fmt({
                template: messages.showPast,
                variables: { count: past.length },
              })

          const hasPast = past.length > 0

          return (
            <div className="space-y-4">
              <ul className="divide-y divide-line">
                {visible.map((sprint) => {
                  const phase = sprintPhase({ sprint, today })

                  const isCurrent = phase === SprintPhase.Current
                  const isUpcoming = phase === SprintPhase.Upcoming

                  const badgeTone = isCurrent
                    ? BadgeTone.Success
                    : isUpcoming
                      ? BadgeTone.Info
                      : BadgeTone.Muted
                  const manualLabel = sprint.fromCadence
                    ? messages.fromSchedule
                    : messages.manual

                  const capacityStoryPoints = sprint.capacityStoryPoints
                  const hasCapacityStoryPoints = capacityStoryPoints !== null
                  const hasTimeGoals = sprint.timeGoals.length > 0

                  return (
                    <li
                      key={sprint.id}
                      className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-semibold">{sprint.name}</h3>
                          <Badge tone={badgeTone}>
                            {messages.phase[phase]}
                          </Badge>
                        </div>
                        <p className="text-sm text-ink-soft">
                          {formatDateRange({
                            locale,
                            from: sprint.startsOn,
                            to: sprint.endsOn,
                          })}
                          {settings && (
                            <>
                              ,{' '}
                              {format.plural(
                                messages.workingDays,
                                sprintWorkingDays({
                                  sprint,
                                  workingDays: settings.workingDays,
                                }),
                              )}
                            </>
                          )}
                          {hasCapacityStoryPoints && (
                            <>
                              ,{' '}
                              {fmt({
                                template: messages.capacityShort,
                                variables: {
                                  sp: format.sp(capacityStoryPoints),
                                },
                              })}
                            </>
                          )}
                          {', '}
                          {manualLabel}
                        </p>
                        {sprint.goal && (
                          <p className="mt-1 text-sm">{sprint.goal}</p>
                        )}
                        {hasTimeGoals && (
                          <p className="mt-1 text-sm text-ink-soft">
                            {fmt({
                              template: messages.timeGoals.summary,
                              variables: {
                                goals: sprint.timeGoals
                                  .map(
                                    (timeGoal) =>
                                      `${typeName({ id: timeGoal.taskTypeId })} ${format.minutes(timeGoal.minutes)}`,
                                  )
                                  .join(', '),
                              },
                            })}
                          </p>
                        )}
                      </div>
                      <div className="flex gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setEditing(sprint)}
                        >
                          <Pencil aria-hidden className="size-4" />
                          {app.actions.edit}
                          <span className="sr-only">: {sprint.name}</span>
                        </Button>
                        {!sprint.fromCadence && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setDeleting(sprint)}
                          >
                            <Trash2 aria-hidden className="size-4" />
                            {app.actions.delete}
                            <span className="sr-only">: {sprint.name}</span>
                          </Button>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ul>
              {hasPast && (
                <Button
                  variant="outline"
                  size="sm"
                  aria-expanded={showPast}
                  onClick={() => setShowPast(!showPast)}
                >
                  {showPastText}
                </Button>
              )}
            </div>
          )
        }}
      </QueryView>

      {editing && (
        <SprintDialog
          sprint={sprintDialogSprint}
          onClose={() => setEditing(null)}
        />
      )}

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={fmt({
          template: messages.deleteTitle,
          variables: { name: deleting?.name ?? '' },
        })}
        description={messages.deleteText}
        confirmLabel={app.actions.delete}
        cancelLabel={app.actions.cancel}
        destructive
        busy={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
      />
    </SettingsCard>
  )
}

interface SprintDialogProps {
  sprint: Sprint | null
  onClose: () => void
}

interface ShowParams {
  error: string | null
}

function SprintDialog(props: SprintDialogProps) {
  const { sprint, onClose } = props

  const messages = useMessages({ dictionary: settingsMessages }).sprints
  const app = useMessages({ dictionary: appMessages })
  const format = useFormat()
  const today = todayIn()
  const [goals, setGoals] = useState(() =>
    goalDrafts({
      goals: sprint?.timeGoals ?? [],
      minutesLabel: format.minutes,
    }),
  )
  const timeGoals = goalsFromDrafts({ rows: goals })
  const [draft, setDraft] = useState({
    name: sprint?.name ?? '',
    startsOn: sprint?.startsOn ?? today,
    endsOn: sprint?.endsOn ?? today,
    goal: sprint?.goal ?? '',
    capacity: sprint?.capacityStoryPoints?.toString() ?? '',
  })
  const [submitted, setSubmitted] = useState(false)

  const save = useSaveSprint({ sprint, onSaved: onClose })

  const isEmpty = draft.capacity.trim() === ''

  const capacity = isEmpty ? null : Number(draft.capacity.replace(',', '.'))
  const isNameValid =
    draft.name.trim() && draft.name.length <= LIMITS.sprintName

  const nameError = isNameValid ? null : messages.nameError
  const isStartsOnValid = isValidDate({ value: draft.startsOn })

  const startsOn = isStartsOnValid
    ? (mutationFieldError({ error: save.error, field: 'startsOn' }) ?? null)
    : messages.dateError
  const isEndsOnInvalid = !isValidDate({ value: draft.endsOn })
  const endsBeforeStart = draft.endsOn < draft.startsOn

  const endsOn = isEndsOnInvalid
    ? messages.dateError
    : endsBeforeStart
      ? (mutationFieldError({ error: save.error, field: 'endsOn' }) ??
        messages.dateError)
      : mutationFieldError({ error: save.error, field: 'endsOn' })
  const isCapacityValid =
    capacity === null || (Number.isFinite(capacity) && capacity >= 0)

  const capacityError = isCapacityValid ? null : messages.capacityError

  const errors = {
    name: nameError,
    startsOn,
    endsOn,
    capacity: capacityError,
  }
  const invalid =
    !(draft.name.trim() && draft.name.length <= LIMITS.sprintName) ||
    !isValidDate({ value: draft.startsOn }) ||
    !isValidDate({ value: draft.endsOn }) ||
    draft.endsOn < draft.startsOn ||
    errors.capacity !== null ||
    timeGoals === null

  const show = (props: ShowParams) => {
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

    save.mutate({
      name: draft.name.trim(),
      startsOn: draft.startsOn,
      endsOn: draft.endsOn,
      goal: draft.goal.trim() || null,
      capacityStoryPoints: capacity,
      timeGoals,
    })
  }

  const dialogContentTitle = sprint
    ? messages.dialog.editTitle
    : messages.dialog.addTitle
  const pendingText = save.isPending
    ? app.actions.saving
    : sprint
      ? app.actions.save
      : messages.add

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
              form="sprint-form"
              disabled={save.isPending}
              aria-busy={save.isPending}
            >
              {pendingText}
            </Button>
          </>
        }
      >
        <form
          id="sprint-form"
          noValidate
          onSubmit={onSubmit}
          className="space-y-5"
        >
          <Field
            label={messages.fields.name}
            error={show({ error: errors.name })}
          >
            {(fieldProps) => (
              <Input
                {...fieldProps}
                autoFocus
                maxLength={LIMITS.sprintName}
                value={draft.name}
                onChange={(event) =>
                  setDraft({ ...draft, name: event.target.value })
                }
              />
            )}
          </Field>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field
              label={messages.fields.startsOn}
              error={show({ error: errors.startsOn })}
            >
              {(fieldProps) => (
                <Input
                  {...fieldProps}
                  type="date"
                  value={draft.startsOn}
                  onChange={(event) =>
                    setDraft({ ...draft, startsOn: event.target.value })
                  }
                />
              )}
            </Field>
            <Field
              label={messages.fields.endsOn}
              error={show({ error: errors.endsOn })}
            >
              {(fieldProps) => (
                <Input
                  {...fieldProps}
                  type="date"
                  min={draft.startsOn}
                  value={draft.endsOn}
                  onChange={(event) =>
                    setDraft({ ...draft, endsOn: event.target.value })
                  }
                />
              )}
            </Field>
          </div>
          <Field label={messages.fields.goal} hint={messages.fields.goalHint}>
            {(fieldProps) => (
              <Textarea
                {...fieldProps}
                maxLength={LIMITS.sprintGoal}
                rows={2}
                value={draft.goal}
                onChange={(event) =>
                  setDraft({ ...draft, goal: event.target.value })
                }
              />
            )}
          </Field>
          <Field
            label={messages.fields.capacity}
            hint={messages.fields.capacityHint}
            error={show({ error: errors.capacity })}
          >
            {(fieldProps) => (
              <Input
                {...fieldProps}
                type="number"
                min={0}
                step={0.5}
                inputMode="decimal"
                className="max-w-32"
                value={draft.capacity}
                onChange={(event) =>
                  setDraft({ ...draft, capacity: event.target.value })
                }
              />
            )}
          </Field>
          <TimeGoalsField
            rows={goals}
            onChange={setGoals}
            showErrors={submitted}
          />
        </form>
      </DialogContent>
    </Dialog>
  )
}
