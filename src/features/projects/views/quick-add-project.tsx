import { useId, useState } from 'react'
import { Plus } from 'lucide-react'
import { Button } from '#/components/ui/button'
import type { Project } from '#/features/projects/data/dto'
import { useMessages } from '#/i18n/context'
import { billingMessages } from '#/i18n/messages/billing'
import { settingsMessages } from '#/i18n/messages/settings'
import { useProjects } from '../controllers/use-projects'
import { ProjectDialog } from './project-dialog'
import { cn } from '#/lib/utils'

export interface QuickAddProjectProps {
  /** Nowy projekt jest już na liście projektów: formularz może go od razu wybrać. */
  onCreated: (created: Project) => void
  /** Przycisk z napisem (gdy nie ma jeszcze żadnego projektu) zamiast samej ikony obok listy. */
  withLabel?: boolean
}

/**
 * Szybkie dodanie projektu prosto z pola „Projekt” (wpis, zadanie, szablon), bez wchodzenia
 * w ustawienia. Na planie Free z kompletem projektów przycisk jest wyłączony i mówi dlaczego.
 */
export function QuickAddProject(props: QuickAddProjectProps) {
  const { onCreated, withLabel = false } = props

  const messages = useMessages({ dictionary: settingsMessages }).projects
  const limits = useMessages({ dictionary: billingMessages }).limits
  const { atLimit } = useProjects()
  const [open, setOpen] = useState(false)
  const limitId = useId()

  const buttonTitle = atLimit ? limits.projects : messages.quickAdd
  const buttonSize = withLabel ? 'sm' : 'icon'
  /** Ikona obok listy ma wysokość pola wyboru. */
  const sizeClasses = withLabel ? 'w-fit' : 'size-11'
  const buttonAriaLabel = withLabel ? undefined : messages.quickAdd
  const buttonAriaDescribedby = atLimit ? limitId : undefined

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size={buttonSize}
        className={cn('shrink-0', sizeClasses)}
        title={buttonTitle}
        aria-label={buttonAriaLabel}
        aria-describedby={buttonAriaDescribedby}
        disabled={atLimit}
        onClick={() => setOpen(true)}
      >
        <Plus aria-hidden className="size-4" />
        {withLabel && messages.quickAdd}
      </Button>
      {atLimit && (
        <span id={limitId} className="sr-only">
          {limits.projects}
        </span>
      )}
      {open && (
        <ProjectDialog
          project={null}
          onClose={() => setOpen(false)}
          onCreated={onCreated}
        />
      )}
    </>
  )
}
