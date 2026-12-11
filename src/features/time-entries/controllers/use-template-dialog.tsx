import { useState } from 'react'
import type { FormEvent } from 'react'
import { Button } from '#/components/ui/button'
import { NoteEditor } from '#/components/note/note-editor'
import { Field, Select } from '#/components/ui/controls'
import { Dialog, DialogContent, DialogSize } from '#/components/ui/dialog'
import { Input } from '#/components/ui/input'
import type { Project } from '#/features/projects/data/dto'
import type { QuickTemplate } from '#/features/templates/data/dto'
import type { TaskType } from '#/features/task-types/data/dto'
import { useMessages } from '#/i18n/context'
import { fmt } from '#/i18n/format'
import { isUrl, parseDuration } from '#/features/time-entries/domain/entries'
import { templateNeeds } from '#/features/templates/domain/templates'
import type { TemplateChoice } from '#/features/templates/domain/templates'
import { appMessages } from '#/i18n/messages/app'
import { entriesMessages } from '#/i18n/messages/entries'

export type { TemplateChoice } from '#/features/templates/domain/templates'

export interface UseTemplateDialogProps {
  template: QuickTemplate
  type: TaskType | undefined
  projects: Array<Project>
  isToday: boolean
  pending: boolean
  onSubmit: (choice: TemplateChoice) => void
  onClose: () => void
}

/**
 * Okno przed zapisem wpisu z szablonu. Sam wybór projektu: lista przycisków (klik zapisuje).
 * Gdy typ pracy wymaga linku albo notatki (np. code review i link do MR) albo trzeba podać czas
 * (dzień z przeszłości, a szablon zwykle włącza timer): krótki formularz.
 */
export function UseTemplateDialog(props: UseTemplateDialogProps) {
  const { template, type, projects, isToday, pending, onSubmit, onClose } =
    props

  const messages = useMessages({ dictionary: entriesMessages })
  const app = useMessages({ dictionary: appMessages })
  const needs = templateNeeds({ template, type, projects, isToday })
  const onlyProject =
    needs.project && !needs.link && !needs.note && !needs.duration
  const onlyDuration =
    needs.duration && !needs.project && !needs.link && !needs.note
  const first = needs.project
    ? 'project'
    : needs.duration
      ? 'duration'
      : needs.link
        ? 'link'
        : 'note'
  const initialProjectId = needs.project
    ? (projects[0]?.id ?? '')
    : (template.projectId ?? '')

  const [projectId, setProjectId] = useState(initialProjectId)
  const [link, setLink] = useState('')
  const [note, setNote] = useState('')
  const [duration, setDuration] = useState('')
  const [submitted, setSubmitted] = useState(false)

  const isLinkBlank = !link.trim()
  const isInvalidLink = !isUrl({ value: link })
  const isLinkTooLong = link.length > 2048

  const linkError = !needs.link
    ? null
    : isLinkBlank
      ? messages.issues.link.required
      : isInvalidLink
        ? messages.issues.link.invalid_url
        : isLinkTooLong
          ? messages.issues.link.too_long
          : null
  const isNoteBlank = !note.trim()
  const isNoteTooLong = note.length > 2000

  const noteError = !needs.note
    ? null
    : isNoteBlank
      ? messages.issues.note.required
      : isNoteTooLong
        ? messages.issues.note.too_long
        : null

  const minutes = needs.duration ? parseDuration({ raw: duration }) : null
  const isDurationMissing =
    needs.duration && (minutes === null || minutes < 1 || minutes > 24 * 60)

  const durationError = isDurationMissing
    ? messages.issues.time.duration_range
    : null

  const submit = (formEvent: FormEvent) => {
    formEvent.preventDefault()
    setSubmitted(true)
    const hasErrors = linkError || noteError || durationError
    if (hasErrors) {
      return
    }

    const askedLink = needs.link ? link.trim() : null
    const askedNote = needs.note ? note.trim() : null

    onSubmit({
      projectId: projectId || null,
      link: askedLink,
      note: askedNote,
      minutes,
    })
  }

  const dialogTitleTemplate = onlyProject
    ? messages.templates.pickTitle
    : onlyDuration
      ? messages.templates.pastTitle
      : messages.templates.detailsTitle
  const dialogContentDescription = onlyProject
    ? messages.templates.pickText
    : onlyDuration
      ? messages.templates.pastText
      : messages.templates.detailsText
  const startsTimer = template.defaultDurationMinutes === null && isToday

  const pendingText = pending
    ? messages.form.saving
    : startsTimer
      ? messages.form.startTimer
      : messages.form.save

  const dialogContentFooter = onlyProject ? undefined : (
    <>
      <Button variant="outline" onClick={onClose}>
        {app.actions.cancel}
      </Button>
      <Button
        type="submit"
        form="use-template-form"
        disabled={pending}
        aria-busy={pending}
      >
        {pendingText}
      </Button>
    </>
  )
  const fieldError = submitted ? durationError : null
  const linkFieldError = submitted ? linkError : null
  const noteFieldError = submitted ? noteError : null

  const onlyProjectView = onlyProject ? (
    <ul className="grid gap-2" aria-busy={pending}>
      {[...projects, null].map((project, index) => {
        const noIndex = index === 0

        const projectFirstMark = noIndex ? '' : undefined
        const boxShadow = project ? undefined : 'inset 0 0 0 1.5px currentColor'

        return (
          <li key={project?.id ?? 'none'}>
            <button
              type="button"
              data-first={projectFirstMark}
              disabled={pending}
              onClick={() =>
                onSubmit({
                  projectId: project?.id ?? null,
                  link: null,
                  note: null,
                  minutes: null,
                })
              }
              className="flex h-11 w-full items-center gap-3 rounded-lg border border-line bg-surface px-3.5 text-left text-sm font-medium hover:border-ink/40 disabled:opacity-60"
            >
              <span
                aria-hidden
                className="size-2.5 shrink-0 rounded-full"
                style={{
                  background: project?.color ?? 'transparent',
                  boxShadow,
                }}
              />
              <span className="min-w-0 flex-1 truncate">
                {project?.name ?? messages.form.noProject}
              </span>
              {project?.key && (
                <span className="text-xs text-ink-soft">{project.key}</span>
              )}
            </button>
          </li>
        )
      })}
    </ul>
  ) : (
    <form
      id="use-template-form"
      noValidate
      onSubmit={submit}
      className="space-y-5"
    >
      {needs.project && (
        <Field label={messages.form.project}>
          {(fieldProps) => (
            <Select
              {...fieldProps}
              data-first=""
              value={projectId}
              onChange={(event) => setProjectId(event.target.value)}
            >
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
              <option value="">{messages.form.noProject}</option>
            </Select>
          )}
        </Field>
      )}
      {needs.duration && (
        <Field
          label={messages.templates.duration}
          hint={messages.templates.durationHint}
          error={fieldError}
        >
          {(fieldProps) => {
            const isDurationFirst = first === 'duration'

            const durationFirstMark = isDurationFirst ? '' : undefined

            return (
              <Input
                {...fieldProps}
                data-first={durationFirstMark}
                inputMode="text"
                autoComplete="off"
                value={duration}
                onChange={(event) => setDuration(event.target.value)}
              />
            )
          }}
        </Field>
      )}
      {needs.link && (
        <Field
          label={type?.linkLabel || messages.form.link}
          error={linkFieldError}
        >
          {(fieldProps) => {
            const isLinkFirst = first === 'link'

            const linkFirstMark = isLinkFirst ? '' : undefined

            return (
              <Input
                {...fieldProps}
                data-first={linkFirstMark}
                type="url"
                inputMode="url"
                placeholder="https://"
                spellCheck={false}
                value={link}
                onChange={(event) => setLink(event.target.value)}
              />
            )
          }}
        </Field>
      )}
      {needs.note && (
        <Field label={messages.form.notes} error={noteFieldError}>
          {(fieldProps) => {
            const isNoteFirst = first === 'note'

            const noteFirstMark = isNoteFirst ? '' : undefined

            return (
              <NoteEditor
                {...fieldProps}
                data-first={noteFirstMark}
                rows={3}
                value={note}
                onValueChange={setNote}
              />
            )
          }}
        </Field>
      )}
    </form>
  )

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        size={DialogSize.Sm}
        title={fmt({
          template: dialogTitleTemplate,
          variables: { name: template.label },
        })}
        description={dialogContentDescription}
        closeLabel={app.actions.close}
        onOpenAutoFocus={(event) => {
          // Fokus od razu na pierwszym wyborze: Enter zapisuje albo przechodzi dalej.
          event.preventDefault()
          ;(event.currentTarget as HTMLElement)
            .querySelector<HTMLElement>('[data-first]')
            ?.focus()
        }}
        footer={dialogContentFooter}
      >
        {onlyProjectView}
      </DialogContent>
    </Dialog>
  )
}
