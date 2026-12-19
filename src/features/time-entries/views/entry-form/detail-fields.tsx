import { Select } from '#/components/ui/controls'
import { Input } from '#/components/ui/input'
import { NoteEditor } from '#/components/note/note-editor'
import {
  ENTRY_LIMITS,
  parseDuration,
  EntryField,
} from '#/features/time-entries/domain/entries'
import { fmt } from '#/i18n/format'
import { cn } from '#/lib/utils'
import { FieldError, FieldLabel, fieldA11y } from './fields'
import type { EntryFormViewModel } from '../../controllers/use-entry-form'
import {
  WorkKind,
  FieldRequirement,
} from '#/features/task-types/domain/work-types'
import { QuickAddProject } from '#/features/projects/views/quick-add-project'

export interface DetailFieldsProps {
  viewModel: EntryFormViewModel
  focusNotes?: boolean
}

/** Projekt, estymata zadania (nie dla spotkań) i notatki. */
export function DetailFields(props: DetailFieldsProps) {
  const { viewModel, focusNotes } = props

  const { messages, format, type, draft } = viewModel
  if (!type) {
    return null
  }

  const hasEstimate = draft.estimate.trim()

  const estimateMinutes = hasEstimate
    ? parseDuration({ raw: draft.estimate })
    : null
  const noteLength = draft.note.length
  const nearLimit = noteLength > ENTRY_LIMITS.note * 0.9

  const hasEstimateIssue = viewModel.issueText(EntryField.Estimate)

  const estimateMinutesText = estimateMinutes
    ? `= ${format.minutes(estimateMinutes)}. `
    : ''

  const estimateMessage = hasEstimateIssue ? (
    <FieldError viewModel={viewModel} field={EntryField.Estimate} />
  ) : (
    <p
      id={`${viewModel.fieldId('estimate')}-hint`}
      className="mt-1.5 text-sm text-ink-soft"
    >
      {estimateMinutesText}
      {messages.form.estimateHint}
    </p>
  )
  const isRequiredDescriptionRequirement =
    type.descriptionRequirement === FieldRequirement.Required

  const fieldLabelNote = isRequiredDescriptionRequirement
    ? messages.form.required
    : messages.form.optional
  const nearLimitClasses = nearLimit
    ? 'font-medium text-destructive'
    : 'text-ink-soft'

  const hasProjects = viewModel.projects.length > 0
  const noProjects = !hasProjects
  const isNotMeeting = type.kind !== WorkKind.Meeting
  const isNotHiddenDescriptionRequirement =
    type.descriptionRequirement !== FieldRequirement.Hidden

  return (
    <>
      {hasProjects && (
        <div>
          <FieldLabel htmlFor={viewModel.fieldId('project')}>
            {messages.form.project}
          </FieldLabel>
          <div className="mt-2 flex gap-2">
            <div className="min-w-0 flex-1">
              <Select
                id={viewModel.fieldId('project')}
                value={draft.projectId}
                onChange={(event) =>
                  viewModel.update({ projectId: event.target.value })
                }
              >
                <option value="">{messages.form.noProject}</option>
                {viewModel.projects.map((archivable) => {
                  const keyText = archivable.key
                    ? `${archivable.name} (${archivable.key})`
                    : archivable.name

                  return (
                    <option key={archivable.id} value={archivable.id}>
                      {keyText}
                    </option>
                  )
                })}
              </Select>
            </div>
            <QuickAddProject
              onCreated={(created) =>
                viewModel.update({ projectId: created.id })
              }
            />
          </div>
        </div>
      )}
      {noProjects && (
        <div>
          <p className="text-sm font-medium">{messages.form.project}</p>
          <div className="mt-2">
            <QuickAddProject
              withLabel
              onCreated={(created) =>
                viewModel.update({ projectId: created.id })
              }
            />
          </div>
        </div>
      )}

      {/* Estymata całego zadania: raport porówna ją z prawdziwym czasem */}
      {isNotMeeting && (
        <div>
          <FieldLabel
            htmlFor={viewModel.fieldId('estimate')}
            note={messages.form.optional}
          >
            {messages.form.estimate}
          </FieldLabel>
          <Input
            {...fieldA11y({
              viewModel,
              field: EntryField.Estimate,
              hint: !viewModel.issueText(EntryField.Estimate),
            })}
            className="mt-2"
            inputMode="text"
            autoComplete="off"
            placeholder={messages.form.estimatePlaceholder}
            value={draft.estimate}
            onChange={(event) =>
              viewModel.update({ estimate: event.target.value })
            }
          />
          {estimateMessage}
        </div>
      )}

      {/* Notatki: co konkretnie zostało zrobione */}
      {isNotHiddenDescriptionRequirement && (
        <div className="sm:col-span-2">
          <div className="flex items-baseline justify-between gap-3">
            <FieldLabel
              htmlFor={viewModel.fieldId('note')}
              note={fieldLabelNote}
            >
              {messages.form.notes}
            </FieldLabel>
            <span
              className={cn('text-xs tabular-nums', nearLimitClasses)}
              aria-hidden
            >
              {noteLength}/{ENTRY_LIMITS.note}
            </span>
          </div>
          <NoteEditor
            {...fieldA11y({ viewModel, field: EntryField.Note, hint: true })}
            rows={5}
            autoFocus={focusNotes}
            maxLength={ENTRY_LIMITS.note}
            placeholder={messages.form.notesPlaceholder}
            className="mt-2"
            value={draft.note}
            onValueChange={(note) => viewModel.update({ note })}
          />
          <p
            id={`${viewModel.fieldId('note')}-hint`}
            className="mt-1.5 text-sm text-ink-soft"
          >
            {messages.form.notesHint}
            {nearLimit && (
              <span className="sr-only">
                {' '}
                {fmt({
                  template: messages.form.notesCount,
                  variables: {
                    count: noteLength,
                    max: ENTRY_LIMITS.note,
                  },
                })}
              </span>
            )}
          </p>
          <FieldError viewModel={viewModel} field={EntryField.Note} />
        </div>
      )}
    </>
  )
}
