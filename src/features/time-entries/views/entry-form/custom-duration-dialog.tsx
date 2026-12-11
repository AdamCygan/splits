import { useId, useState } from 'react'
import { Button } from '#/components/ui/button'
import { Dialog, DialogContent, DialogSize } from '#/components/ui/dialog'
import { Input } from '#/components/ui/input'
import type { TaskType } from '#/features/task-types/data/dto'
import {
  ENTRY_LIMITS,
  parseDuration,
} from '#/features/time-entries/domain/entries'
import { useFormat, useMessages } from '#/i18n/context'
import { appMessages } from '#/i18n/messages/app'
import { entriesMessages } from '#/i18n/messages/entries'
import { cn } from '#/lib/utils'

export interface CustomDurationDialogProps {
  type: TaskType
  onClose: () => void
  onApply: (minutes: number) => void
}

/** Własny czas z menu kontekstowego typu: jedno pole, te same formaty co w formularzu. */
export function CustomDurationDialog(props: CustomDurationDialogProps) {
  const { type, onClose, onApply } = props

  const messages = useMessages({ dictionary: entriesMessages })
  const app = useMessages({ dictionary: appMessages })
  const format = useFormat()
  const id = useId()
  const [value, setValue] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const minutes = parseDuration({ raw: value })
  const valid =
    minutes !== null && minutes >= 1 && minutes <= ENTRY_LIMITS.maxMinutes

  const showsNoValid = submitted && !valid

  const inputAriaInvalid = showsNoValid ? true : undefined
  const resultClasses = showsNoValid ? 'text-destructive' : 'text-ink-soft'
  const resultText = showsNoValid
    ? messages.form.custom.error
    : valid
      ? `= ${format.minutes(minutes)}`
      : ''

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        size={DialogSize.Sm}
        title={`${messages.form.custom.title}: ${type.name}`}
        description={messages.form.custom.description}
        closeLabel={app.actions.close}
        footer={
          <>
            <Button variant="outline" onClick={onClose}>
              {app.actions.cancel}
            </Button>
            <Button type="submit" form={`${id}-form`}>
              {messages.form.custom.apply}
            </Button>
          </>
        }
      >
        <form
          id={`${id}-form`}
          noValidate
          onSubmit={(event) => {
            event.preventDefault()
            event.stopPropagation()
            setSubmitted(true)

            if (valid) {
              onApply(minutes)
            }
          }}
        >
          <label htmlFor={`${id}-input`} className="block text-sm font-medium">
            {messages.form.custom.label}
          </label>
          <Input
            id={`${id}-input`}
            autoFocus
            autoComplete="off"
            className="mt-2"
            placeholder="1h 20m"
            aria-invalid={inputAriaInvalid}
            aria-describedby={`${id}-status`}
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
          <p
            id={`${id}-status`}
            aria-live="polite"
            className={cn('mt-1.5 text-sm', resultClasses)}
          >
            {resultText}
          </p>
        </form>
      </DialogContent>
    </Dialog>
  )
}
