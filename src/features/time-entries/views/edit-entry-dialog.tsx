import { Button } from '#/components/ui/button'
import { Dialog, DialogContent, DialogSize } from '#/components/ui/dialog'
import type { TimeEntry } from '#/features/time-entries/data/dto'
import { useMessages } from '#/i18n/context'
import { appMessages } from '#/i18n/messages/app'
import { entriesMessages } from '#/i18n/messages/entries'
import { EntryForm } from './entry-form'

export interface EditEntryDialogProps {
  entry: TimeEntry
  focusNotes?: boolean
  duplicate?: boolean
  onClose: () => void
}

/**
 * Edycja wpisu w oknie: z listy dnia i z paska działającego timera (wtedy wpis dalej
 * trwa — zmienia się tytuł, typ, link, SP czy notatka, a licznik biegnie dalej).
 * `duplicate`: ten sam formularz z danymi wpisu, ale zapis tworzy nowy wpis.
 */
export function EditEntryDialog(props: EditEntryDialogProps) {
  const { entry, focusNotes = false, duplicate = false, onClose } = props

  const messages = useMessages({ dictionary: entriesMessages })
  const app = useMessages({ dictionary: appMessages })

  const dialogContentTitle = duplicate
    ? messages.form.duplicateTitle
    : messages.form.editTitle
  const dialogContentDescription = duplicate
    ? messages.form.duplicateLead
    : entry.title
  const saveLabel = duplicate ? messages.form.duplicateSave : app.actions.save
  const entryFormEntry = duplicate ? null : entry
  const entryFormCopyOf = duplicate ? entry : null

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        size={DialogSize.Lg}
        title={dialogContentTitle}
        description={dialogContentDescription}
        closeLabel={app.actions.close}
        footer={
          <>
            <Button variant="outline" onClick={onClose}>
              {app.actions.cancel}
            </Button>
            <Button type="submit" form="edit-entry-form">
              {saveLabel}
            </Button>
          </>
        }
      >
        <EntryForm
          formId="edit-entry-form"
          hideSubmit
          workDate={entry.workDate}
          entry={entryFormEntry}
          copyOf={entryFormCopyOf}
          focusNotes={focusNotes}
          onSaved={onClose}
        />
      </DialogContent>
    </Dialog>
  )
}
