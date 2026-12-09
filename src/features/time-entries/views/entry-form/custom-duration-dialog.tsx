import { useId, useState } from 'react'
import { Button } from '#/components/ui/button'
import { Dialog, DialogContent } from '#/components/ui/dialog'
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
export function CustomDurationDialog({
  type,
  onClose,
  onApply,
}: CustomDurationDialogProps) {
  const messages = useMessages({ dictionary: entriesMessages })
  const app = useMessages({ dictionary: appMessages })
  const format = useFormat()
  const id = useId()
  const [value, setValue] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const minutes = parseDuration({ raw: value })
  const valid =
    minutes !== null && minutes >= 1 && minutes <= ENTRY_LIMITS.maxMinutes

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        size="sm"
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
            aria-invalid={submitted && !valid ? true : undefined}
            aria-describedby={`${id}-status`}
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
          <p
            id={`${id}-status`}
            aria-live="polite"
            className={cn(
              'mt-1.5 text-sm',
              submitted && !valid ? 'text-destructive' : 'text-ink-soft',
            )}
          >
            {submitted && !valid
              ? messages.form.custom.error
              : valid
                ? `= ${format.minutes(minutes)}`
                : ''}
          </p>
        </form>
      </DialogContent>
    </Dialog>
  )
}
