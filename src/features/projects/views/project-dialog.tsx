import { useState } from 'react'
import type { FormEvent } from 'react'
import { Button } from '#/components/ui/button'
import { ColorPicker, Field } from '#/components/ui/controls'
import { Dialog, DialogContent } from '#/components/ui/dialog'
import { Input } from '#/components/ui/input'
import type { Project } from '#/features/projects/data/dto'
import { LIMITS, PROJECT_KEY_RE } from '#/features/task-types/domain/rules'
import { usePalette, withCurrent } from '#/features/settings/domain/palette'
import { useMessages } from '#/i18n/context'
import { fmt } from '#/i18n/format'
import { appMessages } from '#/i18n/messages/app'
import { settingsMessages } from '#/i18n/messages/settings'
import { mutationFieldError } from '#/shared/data/mutations'
import { useSaveProject } from '../controllers/use-projects'

export interface ProjectDialogProps {
  /** Edytowany projekt albo null dla nowego. */
  project: Project | null
  onClose: () => void
  /** Po zapisie nowego projektu, np. żeby od razu wybrać go w formularzu. */
  onCreated?: (created: Project) => void
}

/** Dodanie albo edycja projektu: nazwa, klucz (np. WEB) i kolor. */
export function ProjectDialog(props: ProjectDialogProps) {
  const { project, onClose, onCreated } = props

  const messages = useMessages({ dictionary: settingsMessages }).projects
  const app = useMessages({ dictionary: appMessages })
  const palette = usePalette()
  const [draft, setDraft] = useState({
    name: project?.name ?? '',
    key: project?.key ?? '',
    color: project?.color ?? '#2C8FD6',
  })
  const [submitted, setSubmitted] = useState(false)
  const save = useSaveProject({
    project,
    onSaved: (saved) => {
      const isNewProject = project === null
      if (isNewProject) {
        onCreated?.(saved)
      }

      onClose()
    },
  })
  const nameOk =
    draft.name.trim().length > 0 && draft.name.length <= LIMITS.projectName
  const keyOk = draft.key === '' || PROJECT_KEY_RE.test(draft.key)

  const onSubmit = (formEvent: FormEvent) => {
    formEvent.preventDefault()
    // Okno może być otwarte z formularza wpisu: zdarzenie React przechodzi przez portal,
    // więc nie może dojść do formularza pod spodem i zapisać wpisu.
    formEvent.stopPropagation()
    setSubmitted(true)
    const isValid = nameOk && keyOk
    if (isValid) {
      save.mutate({
        name: draft.name.trim(),
        key: draft.key || null,
        color: draft.color,
      })
    }
  }

  const dialogContentTitle = project
    ? fmt({
        template: messages.dialog.editTitle,
        variables: { name: project.name },
      })
    : messages.dialog.addTitle
  const pendingText = save.isPending
    ? app.actions.saving
    : project
      ? app.actions.save
      : messages.add
  const fieldError = submitted
    ? nameOk
      ? mutationFieldError({ error: save.error, field: 'name' })
      : messages.nameError
    : null
  const keyFieldError = submitted
    ? keyOk
      ? mutationFieldError({ error: save.error, field: 'key' })
      : messages.keyError
    : null

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        title={dialogContentTitle}
        closeLabel={app.actions.close}
        footer={
          <>
            <Button variant="outline" onClick={onClose}>
              {app.actions.cancel}
            </Button>
            <Button
              type="submit"
              form="project-form"
              disabled={save.isPending}
              aria-busy={save.isPending}
            >
              {pendingText}
            </Button>
          </>
        }
      >
        <form
          id="project-form"
          noValidate
          onSubmit={onSubmit}
          className="space-y-6"
        >
          <Field label={messages.fields.name} error={fieldError}>
            {(fieldProps) => (
              <Input
                {...fieldProps}
                autoFocus
                maxLength={LIMITS.projectName}
                value={draft.name}
                onChange={(event) =>
                  setDraft({ ...draft, name: event.target.value })
                }
              />
            )}
          </Field>
          <Field
            label={messages.fields.key}
            hint={messages.fields.keyHint}
            error={keyFieldError}
          >
            {(fieldProps) => (
              <Input
                {...fieldProps}
                maxLength={10}
                autoCapitalize="characters"
                spellCheck={false}
                className="max-w-40 uppercase"
                value={draft.key}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    key: event.target.value
                      .toUpperCase()
                      .replace(/[^A-Z0-9]/g, ''),
                  })
                }
              />
            )}
          </Field>
          <ColorPicker
            legend={messages.fields.color}
            value={draft.color}
            onChange={(color) => setDraft({ ...draft, color })}
            swatches={withCurrent({ swatches: palette, current: draft.color })}
          />
        </form>
      </DialogContent>
    </Dialog>
  )
}
