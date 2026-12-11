import { useState } from 'react'
import type { FormEvent } from 'react'
import { Button } from '#/components/ui/button'
import { Field, Textarea } from '#/components/ui/controls'
import { Dialog, DialogContent, DialogSize } from '#/components/ui/dialog'
import { Input } from '#/components/ui/input'
import type { TimeEntry } from '#/features/time-entries/data/dto'
import {
  ENTRY_LIMITS,
  parseDuration,
  withExtension,
} from '#/features/time-entries/domain/entries'
import { useFormat, useMessages } from '#/i18n/context'
import { fmt } from '#/i18n/format'
import { appMessages } from '#/i18n/messages/app'
import { entriesMessages } from '#/i18n/messages/entries'
import { useSaveExtension } from '../controllers/use-task-editing'

const QUICK = [15, 30, 45, 60]

export interface ExtendDialogProps {
  entry: TimeEntry
  onClose: () => void
}

/** „Przedłużyło się”: spotkanie trwało dłużej niż plan; dopisujemy ile i dlaczego. */
export function ExtendDialog(props: ExtendDialogProps) {
  const { entry, onClose } = props

  const messages = useMessages({ dictionary: entriesMessages })
  const app = useMessages({ dictionary: appMessages })
  const format = useFormat()
  const planned = entry.durationMinutes - (entry.extensionMinutes ?? 0)
  const noExtensionMinutes = entry.extensionMinutes === null

  const initialAmount = noExtensionMinutes ? '' : String(entry.extensionMinutes)

  const [amount, setAmount] = useState(initialAmount)
  const [reason, setReason] = useState(entry.extensionNote ?? '')
  const [submitted, setSubmitted] = useState(false)

  const minutes = parseDuration({ raw: amount })
  const max = ENTRY_LIMITS.maxMinutes - planned
  const isAmountBlank = !amount.trim()
  const isAmountOutOfRange = minutes === null || minutes < 1 || minutes > max

  const amountError = isAmountBlank
    ? messages.issues.extension.required
    : isAmountOutOfRange
      ? messages.issues.extension.invalid
      : null
  const isReasonBlank = !reason.trim()
  const isReasonTooLong = reason.length > ENTRY_LIMITS.extensionNote

  const reasonError = isReasonBlank
    ? messages.issues.extensionNote.required
    : isReasonTooLong
      ? messages.issues.extensionNote.too_long
      : null

  const save = useSaveExtension({ entryId: entry.id, onSaved: onClose })

  const submit = (formEvent: FormEvent) => {
    formEvent.preventDefault()
    setSubmitted(true)
    const isInvalid = amountError || reasonError || minutes === null
    if (isInvalid) {
      return
    }

    save.mutate(
      withExtension({ entry, extension: minutes, reason: reason.trim() }),
    )
  }

  const saveLabel = save.isPending
    ? messages.form.saving
    : messages.extension.save
  const hasMinutesAndNoAmountError = minutes && !amountError

  const fieldHint = hasMinutesAndNoAmountError
    ? `${fmt({
        template: messages.extension.total,
        variables: {
          time: format.minutes(planned + minutes),
        },
      })} ${messages.extension.amountHint}`
    : messages.extension.amountHint
  const fieldError = submitted ? amountError : null
  const reasonFieldError = submitted ? reasonError : null

  const hasExtensionMinutes = entry.extensionMinutes !== null

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        size={DialogSize.Sm}
        title={fmt({
          template: messages.extension.title,
          variables: { name: entry.title },
        })}
        description={fmt({
          template: messages.extension.lead,
          variables: {
            planned: format.minutes(planned),
          },
        })}
        closeLabel={app.actions.close}
        footer={
          <>
            {hasExtensionMinutes && (
              <Button
                variant="ghost"
                className="mr-auto"
                disabled={save.isPending}
                onClick={() =>
                  save.mutate(
                    withExtension({ entry, extension: null, reason: null }),
                  )
                }
              >
                {messages.extension.remove}
              </Button>
            )}
            <Button variant="outline" onClick={onClose}>
              {app.actions.cancel}
            </Button>
            <Button
              type="submit"
              form="extend-form"
              disabled={save.isPending}
              aria-busy={save.isPending}
            >
              {saveLabel}
            </Button>
          </>
        }
      >
        <form
          id="extend-form"
          noValidate
          onSubmit={submit}
          className="space-y-5"
        >
          <Field
            label={messages.extension.amount}
            hint={fieldHint}
            error={fieldError}
          >
            {(fieldProps) => (
              <div className="space-y-2">
                <Input
                  {...fieldProps}
                  autoFocus
                  inputMode="text"
                  autoComplete="off"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                />
                <div className="flex flex-wrap gap-1.5">
                  {QUICK.map((presetMinutes) => {
                    const isPresetChosen = minutes === presetMinutes

                    const buttonVariant = isPresetChosen ? 'default' : 'outline'

                    return (
                      <Button
                        key={presetMinutes}
                        type="button"
                        variant={buttonVariant}
                        size="sm"
                        aria-pressed={minutes === presetMinutes}
                        onClick={() => setAmount(String(presetMinutes))}
                      >
                        +{format.minutes(presetMinutes)}
                      </Button>
                    )
                  })}
                </div>
              </div>
            )}
          </Field>
          <Field label={messages.extension.reason} error={reasonFieldError}>
            {(fieldProps) => (
              <Textarea
                {...fieldProps}
                rows={3}
                maxLength={ENTRY_LIMITS.extensionNote}
                placeholder={messages.extension.reasonPlaceholder}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            )}
          </Field>
        </form>
      </DialogContent>
    </Dialog>
  )
}
