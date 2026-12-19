import { useState } from 'react'
import type { FormEvent } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import { Button } from '#/components/ui/button'
import { Field } from '#/components/ui/controls'
import { Dialog, DialogContent, DialogSize } from '#/components/ui/dialog'
import { TimeInput } from '#/components/ui/time-input'
import { minutesBetween } from '#/features/time-entries/domain/entries'
import { useFormat, useMessages } from '#/i18n/context'
import { fmt } from '#/i18n/format'
import { appMessages } from '#/i18n/messages/app'
import { workTimeMessages } from '#/i18n/messages/work-time'
import { useWorkSessionActions } from '../controllers/use-work-time'
import type { WorkSession } from '../data/dto'

export interface WorkHoursDialogProps {
  date: string
  sessions: ReadonlyArray<WorkSession>
  onClose: () => void
}

/** Godziny pracy z dnia: lista, poprawka i dopisanie zapomnianych (od–do). */
export function WorkHoursDialog(props: WorkHoursDialogProps) {
  const { date, sessions, onClose } = props

  const messages = useMessages({ dictionary: workTimeMessages })
  const app = useMessages({ dictionary: appMessages })
  const format = useFormat()
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [submitted, setSubmitted] = useState(false)
  /** Godziny poprawiane w formularzu; null = formularz dopisuje nowe. */
  const [editing, setEditing] = useState<WorkSession | null>(null)

  const resetForm = () => {
    setFrom('')
    setTo('')
    setSubmitted(false)
    setEditing(null)
  }

  const { add, update, remove } = useWorkSessionActions({ onSaved: resetForm })

  const minutes = minutesBetween({ start: from, end: to })
  const isValid = minutes !== null
  const showsError = submitted && !isValid
  const timesError = showsError ? messages.timesError : null

  const labelOf = (session: WorkSession) => {
    const endTime = session.endTime
    const sessionLabel = endTime
      ? format.timeRange(session.startTime, endTime)
      : `${format.time(session.startTime)}–${messages.now}`

    return sessionLabel
  }

  const startEditing = (session: WorkSession) => {
    setEditing(session)
    setSubmitted(false)
    setFrom(session.startTime)
    setTo(session.endTime ?? '')
  }

  const submit = (formEvent: FormEvent) => {
    formEvent.preventDefault()
    formEvent.stopPropagation()
    setSubmitted(true)

    if (!isValid) {
      return
    }

    const input = { workDate: date, startTime: from, endTime: to }
    if (editing) {
      update.mutate({ id: editing.id, input })
    } else {
      add.mutate(input)
    }
  }

  const isSaving = add.isPending || update.isPending
  const noSessions = sessions.length === 0
  const formTitle = editing ? messages.editTitle : messages.add
  const formLead = editing ? messages.editLead : messages.addLead
  const submitLabel = editing ? messages.save : messages.add

  const listView = noSessions ? (
    <p className="text-ink-soft">{messages.empty}</p>
  ) : (
    <ul className="divide-y divide-line rounded-xl border border-line">
      {sessions.map((session) => {
        const sessionLabel = labelOf(session)
        const isEditing = editing?.id === session.id
        const editLabel = fmt({
          template: messages.editLabel,
          variables: { time: sessionLabel },
        })
        const removeLabel = fmt({
          template: messages.removeLabel,
          variables: { time: sessionLabel },
        })

        return (
          <li key={session.id} className="flex items-center gap-3 px-3.5 py-2">
            <span className="flex-1 text-sm tabular-nums">{sessionLabel}</span>
            {!session.running && (
              <Button
                variant="ghost"
                size="icon"
                aria-pressed={isEditing}
                aria-label={editLabel}
                onClick={() => startEditing(session)}
              >
                <Pencil aria-hidden className="size-4" />
              </Button>
            )}
            {!session.running && (
              <Button
                variant="ghost"
                size="icon"
                disabled={remove.isPending}
                aria-label={removeLabel}
                onClick={() => remove.mutate(session.id)}
              >
                <Trash2 aria-hidden className="size-4" />
              </Button>
            )}
          </li>
        )
      })}
    </ul>
  )

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        size={DialogSize.Sm}
        title={messages.dialogTitle}
        description={messages.dialogLead}
        closeLabel={app.actions.close}
      >
        {listView}
        <form
          noValidate
          onSubmit={submit}
          className="mt-6 space-y-4 border-t border-line pt-5"
        >
          <div>
            <h3 className="font-semibold">{formTitle}</h3>
            <p className="text-sm text-ink-soft">{formLead}</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label={messages.from}>
              {(fieldProps) => (
                <TimeInput {...fieldProps} value={from} onChange={setFrom} />
              )}
            </Field>
            <Field label={messages.to} error={timesError}>
              {(fieldProps) => (
                <TimeInput {...fieldProps} value={to} onChange={setTo} />
              )}
            </Field>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={isSaving} aria-busy={isSaving}>
              {submitLabel}
            </Button>
            {editing && (
              <Button type="button" variant="outline" onClick={resetForm}>
                {messages.cancelEdit}
              </Button>
            )}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
