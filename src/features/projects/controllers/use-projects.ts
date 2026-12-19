import { useQuery } from '@tanstack/react-query'
import { FREE_LIMITS } from '#/features/billing/domain/plans'
import { useFreePlan } from '#/features/billing/controllers/use-free-plan'
import { useMessages } from '#/i18n/context'
import { appMessages } from '#/i18n/messages/app'
import { settingsMessages } from '#/i18n/messages/settings'
import { useArchive } from '#/shared/controllers/use-archive'
import { useDataMutation } from '#/shared/data/mutations'
import { splitArchived } from '#/shared/domain/archive'
import { projectsApi } from '../data/client/api'
import type { Project, ProjectInput } from '../data/dto'
import { projectsQuery } from '../data/client/queries'
import { projectKeys } from '#/features/projects/data/client/query-keys'

/** Archiwizacja projektu i czy plan Free pozwala dodać kolejny aktywny projekt. */
export function useProjects() {
  const messages = useMessages({ dictionary: settingsMessages }).projects
  const isFree = useFreePlan()
  const active = splitArchived({
    items: useQuery(projectsQuery).data ?? [],
  }).active
  const archive = useArchive({
    setArchived: projectsApi.setArchived,
    options: {
      invalidate: projectKeys.all,
      messages,
    },
  })

  const atLimit = isFree && active.length >= FREE_LIMITS.projects

  return { archive, atLimit }
}

export interface SaveProjectOptions {
  /** Edytowany projekt albo null dla nowego. */
  project: Project | null
  onSaved: (saved: Project) => void
}

/** Zapis projektu: nowy albo zmiana istniejącego. */
export function useSaveProject(props: SaveProjectOptions) {
  const { project, onSaved } = props

  const messages = useMessages({ dictionary: settingsMessages }).projects
  const app = useMessages({ dictionary: appMessages })

  const successMessage = project ? app.status.saved : messages.created

  return useDataMutation({
    callback: (input: ProjectInput) => {
      const request = project
        ? projectsApi.update(project.id, input)
        : projectsApi.create(input)

      return request
    },
    options: {
      invalidate: [projectKeys.all],
      success: successMessage,
      onSuccess: onSaved,
    },
  })
}
