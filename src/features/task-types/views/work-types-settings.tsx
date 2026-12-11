import { useSaveWorkType, useWorkTypes } from '../controllers/use-work-types'
import { taskTypesQuery } from '../data/client/queries'
import { blankType } from '../domain/work-type-draft'
import { useQuery } from '@tanstack/react-query'
import { Button } from '#/components/ui/button'
import {
  Badge,
  ColorDot,
  ColorPicker,
  Field,
  Select,
  Switch,
  BadgeTone,
} from '#/components/ui/controls'
import { Dialog, DialogContent, DialogSize } from '#/components/ui/dialog'
import { Input } from '#/components/ui/input'
import { Segmented, SegmentedSize } from '#/components/ui/segmented'
import { PlanLimit } from '#/features/billing/views/plan-limit'
import { TimeInputMode } from '#/features/settings/data/dto'
import { usePalette, withCurrent } from '#/features/settings/domain/palette'
import {
  QueryView,
  SectionHeader,
  SettingsCard,
} from '#/features/settings/views/ui'
import { scaleQuery } from '#/features/story-points/data/client/queries'
import type { TaskType, TaskTypeInput } from '#/features/task-types/data/dto'
import { LIMITS } from '#/features/task-types/domain/rules'
import { useFormat, useMessages } from '#/i18n/context'
import { fmt } from '#/i18n/format'
import { appMessages } from '#/i18n/messages/app'
import { billingMessages } from '#/i18n/messages/billing'
import { settingsMessages } from '#/i18n/messages/settings'
import { cn } from '#/lib/utils'
import { mutationFieldError } from '#/shared/data/mutations'
import { splitArchived } from '#/shared/domain/archive'
import { Archive, ArchiveRestore, Check, Pencil, Plus } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { FieldRequirement } from '#/features/task-types/domain/work-types'
import { EditTarget } from '#/shared/domain/edit-target'

export function WorkTypeSettings() {
  const messages = useMessages({ dictionary: settingsMessages }).workTypes
  const app = useMessages({ dictionary: appMessages })
  const format = useFormat()
  const limits = useMessages({ dictionary: billingMessages }).limits
  const [editing, setEditing] = useState<TaskType | EditTarget.New | null>(null)

  const workTypes = useWorkTypes()
  const { archive } = workTypes

  const isNewEditing = editing === EditTarget.New

  const workTypeDialogType = isNewEditing ? null : editing

  return (
    <div>
      <SectionHeader title={messages.title} lead={messages.lead} />
      <QueryView query={taskTypesQuery} skeletonRows={5}>
        {(types) => {
          const { active, archived } = splitArchived({ items: types })
          const customCount = active.filter(
            (archivable) => !archivable.isSystem,
          ).length
          const atLimit = workTypes.atLimit(customCount)

          const buttonAriaDescribedby = atLimit ? 'type-limit' : undefined

          const hasArchived = archived.length > 0

          return (
            <div className="space-y-6">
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
                  <PlanLimit id="type-limit">{limits.workTypes}</PlanLimit>
                )}
                <ul className="divide-y divide-line">
                  {active.map((type) => {
                    const badgeTone = type.isSystem
                      ? BadgeTone.Muted
                      : BadgeTone.Info
                    const customLabel = type.isSystem
                      ? messages.builtIn
                      : messages.custom
                    const spRequirement = type.storyPointsRequirement
                    const isHiddenStoryPointsRequirement =
                      spRequirement === FieldRequirement.Hidden
                    const typeDefaultStoryPoints = type.defaultStoryPoints
                    const noDefaultStoryPoints = typeDefaultStoryPoints === null

                    const requirementTemplates = messages.summary.sp
                    const defaultSpText = noDefaultStoryPoints
                      ? messages.summary.spNoDefault
                      : format.sp(typeDefaultStoryPoints)

                    const hiddenStoryPointsRequirementText =
                      isHiddenStoryPointsRequirement
                        ? messages.summary.spHidden
                        : fmt({
                            template: requirementTemplates[spRequirement],
                            variables: {
                              sp: defaultSpText,
                            },
                          })

                    return (
                      <li
                        key={type.id}
                        className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3"
                      >
                        <ColorDot color={type.color} className="size-4" />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-semibold">{type.name}</h3>
                            <Badge tone={badgeTone}>{customLabel}</Badge>
                            {!type.countsAsFocusWork && (
                              <Badge tone={BadgeTone.Muted}>
                                {messages.notFocus}
                              </Badge>
                            )}
                          </div>
                          <p className="text-sm text-ink-soft">
                            {messages.summary.link[type.linkRequirement]},{' '}
                            {messages.summary.time[type.defaultTimeInput]},{' '}
                            {hiddenStoryPointsRequirementText}
                            {type.defaultTitle &&
                              `, ${fmt({ template: messages.summary.defaultTitle, variables: { title: type.defaultTitle } })}`}
                          </p>
                        </div>
                        <div className="flex gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setEditing(type)}
                          >
                            <Pencil aria-hidden className="size-4" />
                            {app.actions.edit}
                            <span className="sr-only">: {type.name}</span>
                          </Button>
                          {!type.isSystem && (
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={archive.pending}
                              onClick={() => archive.archive(type)}
                            >
                              <Archive aria-hidden className="size-4" />
                              {app.actions.archive}
                              <span className="sr-only">: {type.name}</span>
                            </Button>
                          )}
                        </div>
                      </li>
                    )
                  })}
                </ul>
                {hasArchived && (
                  <details className="mt-4">
                    <summary className="w-fit cursor-pointer rounded-md text-sm font-medium">
                      {fmt({
                        template: messages.archivedTitle,
                        variables: { count: archived.length },
                      })}
                    </summary>
                    <ul className="mt-2 divide-y divide-line">
                      {archived.map((type) => {
                        const hasPendingOrHasAtLimit =
                          archive.pending || atLimit

                        return (
                          <li
                            key={type.id}
                            className="flex items-center gap-3 py-2.5 text-ink-soft"
                          >
                            <ColorDot color={type.color} />
                            <span className="flex-1">{type.name}</span>
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={hasPendingOrHasAtLimit}
                              onClick={() => archive.restore(type)}
                            >
                              <ArchiveRestore aria-hidden className="size-4" />
                              {app.actions.restore}
                              <span className="sr-only">: {type.name}</span>
                            </Button>
                          </li>
                        )
                      })}
                    </ul>
                  </details>
                )}
              </SettingsCard>
            </div>
          )
        }}
      </QueryView>
      {editing && (
        <WorkTypeDialog
          type={workTypeDialogType}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}

interface WorkTypeDialogProps {
  type: TaskType | null
  onClose: () => void
}

interface ShowProps {
  error: string | null
}

function WorkTypeDialog(props: WorkTypeDialogProps) {
  const { type, onClose } = props

  const messages = useMessages({ dictionary: settingsMessages }).workTypes
  const app = useMessages({ dictionary: appMessages })
  const format = useFormat()
  const palette = usePalette()
  const scale = useQuery(scaleQuery).data ?? []
  const [draft, setDraft] = useState<TaskTypeInput>(() => {
    const initialDraft = type
      ? { ...type }
      : blankType({ titleLabel: messages.previewTitle })

    return initialDraft
  })
  const [submitted, setSubmitted] = useState(false)

  const save = useSaveWorkType({ type, onSaved: onClose })

  const isNameValid =
    draft.name.trim() && draft.name.length <= LIMITS.taskTypeName

  const nameError = isNameValid
    ? mutationFieldError({ error: save.error, field: 'name' })
    : messages.nameError
  const isTitleLabelValid =
    draft.titleLabel.trim() && draft.titleLabel.length <= LIMITS.linkLabel

  const titleLabel = isTitleLabelValid ? null : messages.labelError
  const isLinkLabelValid =
    draft.linkRequirement === FieldRequirement.Hidden ||
    (draft.linkLabel.trim() && draft.linkLabel.length <= LIMITS.linkLabel)

  const linkLabel = isLinkLabelValid ? null : messages.labelError

  const errors = {
    name: nameError,
    titleLabel,
    linkLabel,
  }
  const invalid =
    !draft.name.trim() ||
    draft.name.length > LIMITS.taskTypeName ||
    errors.titleLabel !== null ||
    errors.linkLabel !== null

  const show = (props: ShowProps) => {
    const { error } = props

    const visibleError = submitted ? error : null

    return visibleError
  }

  const requirementOptions = [
    FieldRequirement.Hidden,
    FieldRequirement.Optional,
    FieldRequirement.Required,
  ].map((value) => ({ value, label: messages.requirement[value] }))
  const draftStoryPoints = draft.defaultStoryPoints
  const fitsScale =
    draftStoryPoints === null ||
    scale.some((step) => step.points === draftStoryPoints)

  const spOptions = fitsScale
    ? scale
    : [...scale, { id: 'current', points: draftStoryPoints, maxMinutes: 0 }]

  const setSpRequirement = (storyPointsRequirement: FieldRequirement) => {
    const isHiddenStoryPointsRequirement =
      storyPointsRequirement === FieldRequirement.Hidden
    const isRequiredStoryPointsRequirement =
      storyPointsRequirement === FieldRequirement.Required

    const defaultStoryPoints = isHiddenStoryPointsRequirement
      ? null
      : isRequiredStoryPointsRequirement
        ? (draft.defaultStoryPoints ?? scale[0]?.points ?? 1)
        : draft.defaultStoryPoints

    return setDraft({
      ...draft,
      storyPointsRequirement,
      // Wymagane SP potrzebują wartości domyślnej, a typ bez SP nie ma żadnej.
      defaultStoryPoints,
    })
  }

  const onSubmit = (formEvent: FormEvent) => {
    formEvent.preventDefault()
    setSubmitted(true)

    if (!invalid) {
      save.mutate({
        ...draft,
        name: draft.name.trim(),
        titleLabel: draft.titleLabel.trim(),
        defaultTitle: draft.defaultTitle.trim(),
        linkLabel: draft.linkLabel.trim() || 'Link',
      })
    }
  }

  const dialogContentTitle = type
    ? fmt({
        template: messages.dialog.editTitle,
        variables: { name: type.name },
      })
    : messages.dialog.addTitle
  const pendingText = save.isPending
    ? app.actions.saving
    : type
      ? app.actions.save
      : messages.add

  const isNotHiddenLinkRequirement =
    draft.linkRequirement !== FieldRequirement.Hidden
  const isNotHiddenStoryPointsRequirement =
    draft.storyPointsRequirement !== FieldRequirement.Hidden

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        size={DialogSize.Lg}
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
              form="work-type-form"
              disabled={save.isPending}
              aria-busy={save.isPending}
            >
              {pendingText}
            </Button>
          </>
        }
      >
        <div className="grid gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,16rem)]">
          <form
            id="work-type-form"
            noValidate
            onSubmit={onSubmit}
            className="space-y-6"
          >
            <Field
              label={messages.fields.name}
              error={show({ error: errors.name })}
            >
              {(fieldProps) => (
                <Input
                  {...fieldProps}
                  autoFocus
                  maxLength={LIMITS.taskTypeName}
                  value={draft.name}
                  onChange={(event) =>
                    setDraft({ ...draft, name: event.target.value })
                  }
                />
              )}
            </Field>
            <ColorPicker
              legend={messages.fields.color}
              value={draft.color}
              onChange={(color) => setDraft({ ...draft, color })}
              swatches={withCurrent({
                swatches: palette,
                current: draft.color,
              })}
            />
            <Field
              label={messages.fields.titleLabel}
              hint={messages.fields.titleLabelHint}
              error={show({ error: errors.titleLabel })}
            >
              {(fieldProps) => (
                <Input
                  {...fieldProps}
                  maxLength={LIMITS.linkLabel}
                  value={draft.titleLabel}
                  onChange={(event) =>
                    setDraft({ ...draft, titleLabel: event.target.value })
                  }
                />
              )}
            </Field>
            <Field
              label={messages.fields.defaultTitle}
              hint={messages.fields.defaultTitleHint}
            >
              {(fieldProps) => (
                <Input
                  {...fieldProps}
                  maxLength={LIMITS.templateTitle}
                  value={draft.defaultTitle}
                  onChange={(event) =>
                    setDraft({ ...draft, defaultTitle: event.target.value })
                  }
                />
              )}
            </Field>
            <Segmented<FieldRequirement>
              label={messages.fields.link}
              value={draft.linkRequirement}
              onChange={(linkRequirement) =>
                setDraft({ ...draft, linkRequirement })
              }
              options={requirementOptions}
              size={SegmentedSize.Sm}
            />
            {isNotHiddenLinkRequirement && (
              <Field
                label={messages.fields.linkLabel}
                hint={messages.fields.linkLabelHint}
                error={show({ error: errors.linkLabel })}
              >
                {(fieldProps) => (
                  <Input
                    {...fieldProps}
                    maxLength={LIMITS.linkLabel}
                    value={draft.linkLabel}
                    onChange={(event) =>
                      setDraft({ ...draft, linkLabel: event.target.value })
                    }
                  />
                )}
              </Field>
            )}
            <Segmented<FieldRequirement>
              label={messages.fields.description}
              value={draft.descriptionRequirement}
              onChange={(descriptionRequirement) =>
                setDraft({ ...draft, descriptionRequirement })
              }
              options={requirementOptions}
              size={SegmentedSize.Sm}
            />
            <Segmented<TimeInputMode>
              label={messages.fields.timeInput}
              value={draft.defaultTimeInput}
              onChange={(defaultTimeInput) =>
                setDraft({ ...draft, defaultTimeInput })
              }
              options={[TimeInputMode.Range, TimeInputMode.Duration].map(
                (value) => ({
                  value,
                  label: messages.timeInput[value],
                }),
              )}
              size={SegmentedSize.Sm}
            />
            <div>
              <Segmented<FieldRequirement>
                label={messages.fields.sp}
                value={draft.storyPointsRequirement}
                onChange={setSpRequirement}
                options={[
                  FieldRequirement.Hidden,
                  FieldRequirement.Optional,
                  FieldRequirement.Required,
                ].map((value) => ({
                  value,
                  label: messages.spRequirement[value],
                }))}
                size={SegmentedSize.Sm}
              />
              <p className="mt-1.5 text-sm text-ink-soft">
                {messages.spRequirementHint[draft.storyPointsRequirement]}
              </p>
            </div>
            {isNotHiddenStoryPointsRequirement && (
              <Field
                label={messages.fields.defaultSp}
                hint={messages.fields.defaultSpHint}
              >
                {(fieldProps) => {
                  const isOptionalStoryPointsRequirement =
                    draft.storyPointsRequirement === FieldRequirement.Optional

                  return (
                    <Select
                      {...fieldProps}
                      value={draft.defaultStoryPoints ?? ''}
                      onChange={(event) => {
                        const isEmpty = event.target.value === ''

                        const pickedStoryPoints = isEmpty
                          ? null
                          : Number(event.target.value)

                        return setDraft({
                          ...draft,
                          defaultStoryPoints: pickedStoryPoints,
                        })
                      }}
                    >
                      {isOptionalStoryPointsRequirement && (
                        <option value="">{messages.noSpOption}</option>
                      )}
                      {spOptions.map((spOption) => (
                        <option key={spOption.points} value={spOption.points}>
                          {format.sp(spOption.points)}
                        </option>
                      ))}
                    </Select>
                  )
                }}
              </Field>
            )}
            <Switch
              label={messages.fields.focus}
              description={messages.fields.focusHint}
              checked={draft.countsAsFocusWork}
              onCheckedChange={(countsAsFocusWork) =>
                setDraft({ ...draft, countsAsFocusWork })
              }
            />
          </form>

          <EntryPreview
            draft={draft}
            scale={scale.map((step) => step.points)}
          />
        </div>
      </DialogContent>
    </Dialog>
  )
}

interface EntryPreviewProps {
  draft: TaskTypeInput
  scale: Array<number>
}

interface LabelProps {
  text: string
  requirement: FieldRequirement
}

/** Podgląd formularza wpisu na żywo — widać od razu, co zobaczy użytkownik przy logowaniu czasu. */
function EntryPreview(props: EntryPreviewProps) {
  const { draft, scale } = props

  const messages = useMessages({ dictionary: settingsMessages }).workTypes
  const app = useMessages({ dictionary: appMessages })

  const label = (props: LabelProps) => {
    const { text, requirement } = props

    const isRequiredRequirement = requirement === FieldRequirement.Required
    const isOptionalRequirement = requirement === FieldRequirement.Optional

    return (
      <p className="mb-1 text-xs font-medium">
        {text}
        {isRequiredRequirement && (
          <span className="text-ink-soft"> {app.status.required}</span>
        )}
        {isOptionalRequirement && (
          <span className="text-ink-soft"> {app.status.optional}</span>
        )}
      </p>
    )
  }

  const box = <div className="h-8 rounded-md border border-input bg-surface" />

  const isRangeDefaultTimeInput = draft.defaultTimeInput === TimeInputMode.Range

  const rangeDefaultTimeInputView = isRangeDefaultTimeInput ? (
    <div className="grid grid-cols-2 gap-2">
      <div>
        {label({
          text: messages.previewStart,
          requirement: FieldRequirement.Required,
        })}
        {box}
      </div>
      <div>
        {label({
          text: messages.previewEnd,
          requirement: FieldRequirement.Required,
        })}
        {box}
      </div>
    </div>
  ) : (
    <div>
      {label({
        text: messages.previewDuration,
        requirement: FieldRequirement.Required,
      })}
      {box}
    </div>
  )
  const noDefaultStoryPoints = draft.defaultStoryPoints === null

  const defaultStoryPointsClasses = noDefaultStoryPoints
    ? 'border-[var(--selected)] bg-[var(--selected)] text-[var(--on-selected)]'
    : 'border-line text-ink-soft'

  const isNotHiddenLinkRequirement =
    draft.linkRequirement !== FieldRequirement.Hidden
  const isNotHiddenStoryPointsRequirement =
    draft.storyPointsRequirement !== FieldRequirement.Hidden
  const isOptionalStoryPointsRequirement =
    draft.storyPointsRequirement === FieldRequirement.Optional
  const isNotHiddenDescriptionRequirement =
    draft.descriptionRequirement !== FieldRequirement.Hidden

  return (
    <aside
      aria-label={messages.preview}
      className="self-start rounded-xl border border-line bg-paper p-4 md:sticky md:top-0"
    >
      <p className="mb-3 flex items-center gap-2 text-sm font-semibold">
        <ColorDot color={draft.color} />
        {draft.name || messages.preview}
      </p>
      <div className="space-y-3" aria-hidden>
        <div>
          {label({
            text: draft.titleLabel || messages.previewTitle,
            requirement: FieldRequirement.Required,
          })}
          {box}
        </div>
        {isNotHiddenLinkRequirement && (
          <div>
            {label({
              text: draft.linkLabel || 'Link',
              requirement: draft.linkRequirement,
            })}
            {box}
          </div>
        )}
        {rangeDefaultTimeInputView}
        {isNotHiddenStoryPointsRequirement && (
          <div>
            {label({ text: 'SP', requirement: draft.storyPointsRequirement })}
            <div className="flex flex-wrap gap-1">
              {isOptionalStoryPointsRequirement && (
                <span
                  className={cn(
                    'rounded border px-1.5 py-0.5 text-xs',
                    defaultStoryPointsClasses,
                  )}
                >
                  {messages.noSpOption}
                </span>
              )}
              {scale.map((points) => {
                const isDefaultPoints = points === draft.defaultStoryPoints

                const pointsClasses = isDefaultPoints
                  ? 'border-[var(--selected)] bg-[var(--selected)] text-[var(--on-selected)]'
                  : 'border-line text-ink-soft'

                return (
                  <span
                    key={points}
                    className={cn(
                      'rounded border px-1.5 py-0.5 text-xs',
                      pointsClasses,
                    )}
                  >
                    {points}
                  </span>
                )
              })}
            </div>
          </div>
        )}
        {isNotHiddenDescriptionRequirement && (
          <div>
            {label({
              text: messages.previewDescription,
              requirement: draft.descriptionRequirement,
            })}
            <div className="h-14 rounded-md border border-input bg-surface" />
          </div>
        )}
        <div className="flex justify-end">
          <span className="inline-flex items-center gap-1.5 rounded-md bg-[var(--selected)] px-2.5 py-1.5 text-xs font-medium text-[var(--on-selected)]">
            <Check className="size-3" />
            {messages.previewSave}
          </span>
        </div>
      </div>
    </aside>
  )
}
