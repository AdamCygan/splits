import { useState } from 'react'
import type { FormEvent } from 'react'
import { Archive, ArchiveRestore, Pencil, Plus, Trash2 } from 'lucide-react'
import { Button } from '#/components/ui/button'
import {
  Badge,
  ColorDot,
  ColorPicker,
  Field,
  BadgeTone,
} from '#/components/ui/controls'
import {
  ConfirmDialog,
  Dialog,
  DialogContent,
  DialogSize,
} from '#/components/ui/dialog'
import { Input } from '#/components/ui/input'
import { splitArchived } from '#/shared/domain/archive'
import type { Project } from '#/features/projects/data/dto'
import type { Tag, TagInput } from '#/features/tags/data/dto'
import { LIMITS, PROJECT_KEY_RE } from '#/features/task-types/domain/rules'
import { useMessages } from '#/i18n/context'
import { fmt } from '#/i18n/format'
import { appMessages } from '#/i18n/messages/app'
import { settingsMessages } from '#/i18n/messages/settings'
import { mutationFieldError } from '#/shared/data/mutations'
import { projectsQuery } from '../data/client/queries'
import { tagsQuery } from '#/features/tags/data/client/queries'
import { usePalette, withCurrent } from '#/features/settings/domain/palette'
import {
  QueryView,
  SectionHeader,
  SettingsCard,
} from '#/features/settings/views/ui'
import { PlanLimit } from '#/features/billing/views/plan-limit'
import { billingMessages } from '#/i18n/messages/billing'
import { useProjects, useSaveProject } from '../controllers/use-projects'
import { useSaveTag, useTagActions } from '#/features/tags/controllers/use-tags'
import { EditTarget } from '#/shared/domain/edit-target'

export function ProjectSettings() {
  const messages = useMessages({ dictionary: settingsMessages })

  return (
    <div className="space-y-6">
      <SectionHeader
        title={messages.sections.projects.title}
        lead={messages.projects.lead}
      />
      <Projects />
      <Tags />
    </div>
  )
}

function Projects() {
  const messages = useMessages({ dictionary: settingsMessages }).projects
  const app = useMessages({ dictionary: appMessages })
  const limits = useMessages({ dictionary: billingMessages }).limits
  const [editing, setEditing] = useState<Project | EditTarget.New | null>(null)
  const { archive, atLimit } = useProjects()

  const buttonAriaDescribedby = atLimit ? 'project-limit' : undefined
  const isNewEditing = editing === EditTarget.New

  const projectDialogProject = isNewEditing ? null : editing

  return (
    <SettingsCard
      title={messages.title}
      actions={
        <Button
          onClick={() => setEditing(EditTarget.New)}
          disabled={atLimit}
          aria-describedby={buttonAriaDescribedby}
        >
          <Plus aria-hidden className="size-4" />
          {messages.add}
        </Button>
      }
    >
      {atLimit && <PlanLimit id="project-limit">{limits.projects}</PlanLimit>}
      <QueryView query={projectsQuery}>
        {(projects) => {
          const { active, archived } = splitArchived({ items: projects })

          const noActive = active.length === 0

          const activeView = noActive ? (
            <p className="text-ink-soft">{messages.empty}</p>
          ) : (
            <ul className="divide-y divide-line">
              {active.map((project) => (
                <li
                  key={project.id}
                  className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3"
                >
                  <ColorDot color={project.color} className="size-4" />
                  <h3 className="min-w-0 flex-1 font-semibold">
                    {project.name}{' '}
                    {project.key && (
                      <Badge tone={BadgeTone.Muted}>{project.key}</Badge>
                    )}
                  </h3>
                  <div className="flex gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setEditing(project)}
                    >
                      <Pencil aria-hidden className="size-4" />
                      {app.actions.edit}
                      <span className="sr-only">: {project.name}</span>
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => archive.archive(project)}
                    >
                      <Archive aria-hidden className="size-4" />
                      {app.actions.archive}
                      <span className="sr-only">: {project.name}</span>
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )

          const hasArchived = archived.length > 0

          return (
            <>
              {activeView}
              {hasArchived && (
                <details className="mt-4">
                  <summary className="w-fit cursor-pointer rounded-md text-sm font-medium">
                    {fmt({
                      template: messages.archivedTitle,
                      variables: { count: archived.length },
                    })}
                  </summary>
                  <ul className="mt-2 divide-y divide-line">
                    {archived.map((project) => (
                      <li
                        key={project.id}
                        className="flex items-center gap-3 py-2.5 text-ink-soft"
                      >
                        <ColorDot color={project.color} />
                        <span className="flex-1">{project.name}</span>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => archive.restore(project)}
                        >
                          <ArchiveRestore aria-hidden className="size-4" />
                          {app.actions.restore}
                          <span className="sr-only">: {project.name}</span>
                        </Button>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </>
          )
        }}
      </QueryView>
      {editing && (
        <ProjectDialog
          project={projectDialogProject}
          onClose={() => setEditing(null)}
        />
      )}
    </SettingsCard>
  )
}

interface ProjectDialogProps {
  project: Project | null
  onClose: () => void
}

function ProjectDialog(props: ProjectDialogProps) {
  const { project, onClose } = props

  const messages = useMessages({ dictionary: settingsMessages }).projects
  const app = useMessages({ dictionary: appMessages })
  const palette = usePalette()
  const [draft, setDraft] = useState({
    name: project?.name ?? '',
    key: project?.key ?? '',
    color: project?.color ?? '#2C8FD6',
  })
  const [submitted, setSubmitted] = useState(false)
  const save = useSaveProject({ project, onSaved: onClose })
  const nameOk =
    draft.name.trim().length > 0 && draft.name.length <= LIMITS.projectName
  const keyOk = draft.key === '' || PROJECT_KEY_RE.test(draft.key)

  const onSubmit = (formEvent: FormEvent) => {
    formEvent.preventDefault()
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

function Tags() {
  const messages = useMessages({ dictionary: settingsMessages }).projects
  const app = useMessages({ dictionary: appMessages })
  const palette = usePalette()
  const [draft, setDraft] = useState<TagInput>({
    name: '',
    color: palette[1]!.value,
  })
  const [submitted, setSubmitted] = useState(false)
  const [editing, setEditing] = useState<Tag | null>(null)
  const [deleting, setDeleting] = useState<Tag | null>(null)

  const { create, remove } = useTagActions({
    onCreated: () => {
      setDraft({ name: '', color: draft.color })
      setSubmitted(false)
    },
    onRemoved: () => setDeleting(null),
  })
  const nameOk =
    draft.name.trim().length > 0 && draft.name.length <= LIMITS.tagName

  const fieldError = submitted
    ? nameOk
      ? mutationFieldError({ error: create.error, field: 'name' })
      : messages.tagNameError
    : null

  return (
    <SettingsCard title={messages.tagsTitle} lead={messages.tagsLead}>
      <QueryView query={tagsQuery}>
        {(tags) => {
          const noTags = tags.length === 0

          const tagsView = noTags ? (
            <p className="text-ink-soft">{messages.tagsEmpty}</p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {tags.map((tag) => (
                <li
                  key={tag.id}
                  className="inline-flex items-center gap-1 rounded-full border border-line bg-surface py-1 pr-1 pl-3 text-sm"
                >
                  <ColorDot color={tag.color} className="size-2.5" />
                  <span className="ml-1 font-medium">{tag.name}</span>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-7 rounded-full"
                    aria-label={fmt({
                      template: messages.editTag,
                      variables: { name: tag.name },
                    })}
                    onClick={() => setEditing(tag)}
                  >
                    <Pencil aria-hidden className="size-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-7 rounded-full"
                    aria-label={fmt({
                      template: messages.deleteTag,
                      variables: { name: tag.name },
                    })}
                    onClick={() => setDeleting(tag)}
                  >
                    <Trash2 aria-hidden className="size-3.5" />
                  </Button>
                </li>
              ))}
            </ul>
          )

          return tagsView
        }}
      </QueryView>

      <form
        noValidate
        className="mt-6 grid gap-4 border-t border-line pt-5 sm:grid-cols-[minmax(0,16rem)_minmax(0,1fr)_auto] sm:items-end"
        onSubmit={(event) => {
          event.preventDefault()
          setSubmitted(true)

          if (nameOk) {
            create.mutate({ name: draft.name.trim(), color: draft.color })
          }
        }}
      >
        <Field label={messages.tagName} error={fieldError}>
          {(fieldProps) => (
            <Input
              {...fieldProps}
              maxLength={LIMITS.tagName}
              value={draft.name}
              onChange={(event) =>
                setDraft({ ...draft, name: event.target.value })
              }
            />
          )}
        </Field>
        <ColorPicker
          legend={messages.tagColor}
          value={draft.color}
          onChange={(color) => setDraft({ ...draft, color })}
          swatches={palette}
        />
        <Button
          type="submit"
          disabled={create.isPending}
          aria-busy={create.isPending}
        >
          <Plus aria-hidden className="size-4" />
          {messages.addTag}
        </Button>
      </form>

      {editing && <TagDialog tag={editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={fmt({
          template: messages.deleteTagTitle,
          variables: { name: deleting?.name ?? '' },
        })}
        description={messages.deleteTagText}
        confirmLabel={app.actions.delete}
        cancelLabel={app.actions.cancel}
        destructive
        busy={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
      />
    </SettingsCard>
  )
}

interface TagDialogProps {
  tag: Tag
  onClose: () => void
}

function TagDialog(props: TagDialogProps) {
  const { tag, onClose } = props

  const messages = useMessages({ dictionary: settingsMessages }).projects
  const app = useMessages({ dictionary: appMessages })
  const palette = usePalette()
  const [draft, setDraft] = useState<TagInput>({
    name: tag.name,
    color: tag.color,
  })
  const [submitted, setSubmitted] = useState(false)
  const save = useSaveTag({ tag, onSaved: onClose })
  const nameOk =
    draft.name.trim().length > 0 && draft.name.length <= LIMITS.tagName

  const saveLabel = save.isPending ? app.actions.saving : app.actions.save
  const fieldError = submitted
    ? nameOk
      ? mutationFieldError({ error: save.error, field: 'name' })
      : messages.tagNameError
    : null

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        size={DialogSize.Sm}
        title={fmt({
          template: messages.editTag,
          variables: { name: tag.name },
        })}
        closeLabel={app.actions.close}
        footer={
          <>
            <Button variant="outline" onClick={onClose}>
              {app.actions.cancel}
            </Button>
            <Button type="submit" form="tag-form" disabled={save.isPending}>
              {saveLabel}
            </Button>
          </>
        }
      >
        <form
          id="tag-form"
          noValidate
          className="space-y-6"
          onSubmit={(event) => {
            event.preventDefault()
            setSubmitted(true)

            if (nameOk) {
              save.mutate({ name: draft.name.trim(), color: draft.color })
            }
          }}
        >
          <Field label={messages.tagName} error={fieldError}>
            {(fieldProps) => (
              <Input
                {...fieldProps}
                autoFocus
                maxLength={LIMITS.tagName}
                value={draft.name}
                onChange={(event) =>
                  setDraft({ ...draft, name: event.target.value })
                }
              />
            )}
          </Field>
          <ColorPicker
            legend={messages.tagColor}
            value={draft.color}
            onChange={(color) => setDraft({ ...draft, color })}
            swatches={withCurrent({ swatches: palette, current: draft.color })}
          />
        </form>
      </DialogContent>
    </Dialog>
  )
}
