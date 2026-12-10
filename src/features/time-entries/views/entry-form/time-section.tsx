import { Clock } from 'lucide-react'
import { Button } from '#/components/ui/button'
import { Input } from '#/components/ui/input'
import { Segmented } from '#/components/ui/segmented'
import { TimeInput } from '#/components/ui/time-input'
import { fmt } from '#/i18n/format'
import { FieldError, chipClass, fieldA11y } from './fields'
import { QUICK_DURATIONS, TimerMode } from '../../domain/entry-form'
import type { DraftMode } from '../../domain/entry-form'
import type { EntryFormViewModel } from '../../controllers/use-entry-form'
import { TimeInputMode } from '#/features/settings/data/dto'
import { EntryField } from '#/features/time-entries/domain/entries'

export interface TimeSectionProps {
  viewModel: EntryFormViewModel
}

/** Czas wpisu: timer od teraz, godziny od–do albo czas trwania z szybkimi wartościami. */
export function TimeSection({ viewModel }: TimeSectionProps) {
  const { messages, format, draft, minutes } = viewModel
  const timeId = viewModel.fieldId('time')

  return (
    <div className="sm:col-span-2">
      <Segmented<DraftMode>
        label={messages.form.time}
        size="sm"
        value={draft.mode}
        onChange={viewModel.setMode}
        options={viewModel.timeOptions}
      />
      <div className="mt-3">
        {draft.mode === TimerMode.Timer ? (
          <div>
            <label htmlFor={timeId} className="block text-sm text-ink-soft">
              {messages.form.startedAt}
            </label>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <TimeInput
                {...fieldA11y({
                  viewModel,
                  field: EntryField.Time,
                  hint: true,
                })}
                className="w-40"
                value={draft.start}
                onChange={(start) => viewModel.update({ start })}
              />
              <Button
                type="button"
                variant="outline"
                onClick={viewModel.startNow}
              >
                <Clock aria-hidden className="size-4" />
                {messages.form.now}
              </Button>
            </div>
            <p id={`${timeId}-hint`} className="mt-1.5 text-sm text-ink-soft">
              {messages.form.timerHint}
            </p>
          </div>
        ) : draft.mode === TimeInputMode.Range ? (
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label htmlFor={timeId} className="block text-sm text-ink-soft">
                {messages.form.start}
              </label>
              <TimeInput
                {...fieldA11y({ viewModel, field: EntryField.Time })}
                className="mt-1 w-40"
                value={draft.start}
                onChange={(start) => viewModel.update({ start })}
              />
            </div>
            <div>
              <label
                htmlFor={viewModel.fieldId('end')}
                className="block text-sm text-ink-soft"
              >
                {messages.form.end}
              </label>
              <TimeInput
                {...fieldA11y({ viewModel, field: EntryField.Time })}
                id={viewModel.fieldId('end')}
                className="mt-1 w-40"
                value={draft.end}
                onChange={(end) => viewModel.update({ end })}
              />
            </div>
            <p
              className="pb-3 text-sm font-medium tabular-nums"
              aria-live="polite"
            >
              {minutes ? format.minutes(minutes) : ''}
            </p>
          </div>
        ) : (
          <div>
            <label htmlFor={timeId} className="sr-only">
              {messages.form.duration}
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                {...fieldA11y({
                  viewModel,
                  field: EntryField.Time,
                  hint: true,
                })}
                inputMode="text"
                autoComplete="off"
                className="w-36"
                placeholder="1h 15m"
                value={draft.duration}
                onChange={(event) =>
                  viewModel.update({ duration: event.target.value })
                }
              />
              <div
                role="group"
                aria-label={messages.form.quick}
                className="flex flex-wrap gap-1.5"
              >
                {QUICK_DURATIONS.map((quickDuration) => (
                  <button
                    key={quickDuration}
                    type="button"
                    aria-pressed={minutes === quickDuration}
                    onClick={() =>
                      viewModel.update({ duration: String(quickDuration) })
                    }
                    className={chipClass}
                  >
                    {format.minutes(quickDuration)}
                  </button>
                ))}
              </div>
            </div>
            <p id={`${timeId}-hint`} className="mt-1.5 text-sm text-ink-soft">
              {minutes ? (
                <span className="font-medium text-ink">
                  = {format.minutes(minutes)}.{' '}
                </span>
              ) : null}
              {messages.form.durationHint}
            </p>
          </div>
        )}
        <FieldError viewModel={viewModel} field={EntryField.Time} />
        <FieldError viewModel={viewModel} field={EntryField.Extension} />
        {draft.extensionMinutes !== null &&
          !viewModel.issueText(EntryField.Extension) && (
            <p className="mt-1.5 text-sm text-ink-soft">
              {fmt({
                template: messages.extension.inForm,
                variables: {
                  time: format.minutes(draft.extensionMinutes),
                  reason: draft.extensionNote ?? '',
                },
              })}
            </p>
          )}
      </div>
    </div>
  )
}
