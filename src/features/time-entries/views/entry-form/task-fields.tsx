import { Link2 } from 'lucide-react'
import { Input } from '#/components/ui/input'
import {
  ENTRY_LIMITS,
  EntryField,
} from '#/features/time-entries/domain/entries'
import { fmt } from '#/i18n/format'
import { FieldError, FieldLabel, fieldA11y } from './fields'
import type { EntryFormViewModel } from '../../controllers/use-entry-form'
import { FieldRequirement } from '#/features/task-types/domain/work-types'

export interface TaskFieldsProps {
  viewModel: EntryFormViewModel
}

/** Tytuł zadania i link (link wg ustawień typu: ukryty, opcjonalny albo wymagany). */
export function TaskFields(props: TaskFieldsProps) {
  const { viewModel } = props

  const { messages, type, draft } = viewModel
  if (!type) {
    return null
  }

  const linkHint =
    Boolean(viewModel.taskKey) && !viewModel.issueText(EntryField.Link)

  const isRequiredLinkRequirement =
    type.linkRequirement === FieldRequirement.Required

  const fieldLabelNote = isRequiredLinkRequirement
    ? messages.form.required
    : messages.form.optional

  const isNotHiddenLinkRequirement =
    type.linkRequirement !== FieldRequirement.Hidden
  const taskKey = viewModel.taskKey
  const hasLinkHintAndHasTaskKey = linkHint && taskKey

  return (
    <>
      <div className="sm:col-span-2">
        <FieldLabel
          htmlFor={viewModel.fieldId('title')}
          note={messages.form.required}
        >
          {type.titleLabel}
        </FieldLabel>
        <Input
          ref={viewModel.titleRef}
          {...fieldA11y({ viewModel, field: EntryField.Title })}
          className="mt-2"
          autoComplete="off"
          maxLength={ENTRY_LIMITS.title}
          value={draft.title}
          onChange={(event) => viewModel.update({ title: event.target.value })}
        />
        <FieldError viewModel={viewModel} field={EntryField.Title} />
      </div>

      {isNotHiddenLinkRequirement && (
        <div className="sm:col-span-2">
          <FieldLabel htmlFor={viewModel.fieldId('link')} note={fieldLabelNote}>
            {type.linkLabel || messages.form.link}
          </FieldLabel>
          <div className="relative mt-2">
            <Link2
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-soft"
            />
            <Input
              {...fieldA11y({
                viewModel,
                field: EntryField.Link,
                hint: Boolean(taskKey),
              })}
              type="url"
              inputMode="url"
              className="pl-10"
              placeholder="https://"
              spellCheck={false}
              value={draft.link}
              onChange={(event) =>
                viewModel.update({ link: event.target.value })
              }
            />
          </div>
          {hasLinkHintAndHasTaskKey && (
            <p
              id={`${viewModel.fieldId('link')}-hint`}
              className="mt-1.5 text-sm text-ink-soft"
            >
              {fmt({
                template: messages.form.detected,
                variables: { key: taskKey },
              })}
            </p>
          )}
          <FieldError viewModel={viewModel} field={EntryField.Link} />
        </div>
      )}
    </>
  )
}
