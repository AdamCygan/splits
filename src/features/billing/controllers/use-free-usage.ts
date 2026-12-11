import { useQuery } from '@tanstack/react-query'
import { projectsQuery } from '#/features/projects/data/client/queries'
import { statusesQuery } from '#/features/task-statuses/data/client/queries'
import { taskTypesQuery } from '#/features/task-types/data/client/queries'
import { templatesQuery } from '#/features/templates/data/client/queries'
import { splitArchived } from '#/shared/domain/archive'
import { freeUsage } from '../domain/plans'

/** Wykorzystanie limitów Free (strona planu); null, dopóki dane się ładują. */
export function useFreeUsage() {
  const projects = useQuery(projectsQuery).data
  const templates = useQuery(templatesQuery).data
  const statuses = useQuery(statusesQuery).data
  const types = useQuery(taskTypesQuery).data
  const isLoading = !projects || !templates || !statuses || !types
  if (isLoading) {
    return null
  }

  return freeUsage({
    counts: {
      projects: splitArchived({ items: projects }).active.length,
      quickTemplates: templates.length,
      statuses: splitArchived({ items: statuses }).active.length,
      customWorkTypes: types.filter((type) => {
        const notIsSystemAndNoArchivedAt = !type.isSystem && !type.archivedAt

        return notIsSystemAndNoArchivedAt
      }).length,
    },
  })
}
