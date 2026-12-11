import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { QueryClient } from '@tanstack/react-query'
import { appApi } from './api'
import type { Bootstrap } from '#/features/app/data/dto'
import { setCurrentUser } from '#/features/auth/data/client/session'
import { appKeys } from './query-keys'
import { templateKeys } from '#/features/templates/data/client/query-keys'
import { projectKeys } from '#/features/projects/data/client/query-keys'
import { storyPointKeys } from '#/features/story-points/data/client/query-keys'
import { taskTypeKeys } from '#/features/task-types/data/client/query-keys'
import { settingsKeys } from '#/features/settings/data/client/query-keys'
import { accountKeys } from '#/features/account/data/client/query-keys'
import { entryKeys } from '#/features/time-entries/data/client/query-keys'
import { workspaceKeys } from '#/features/workspaces/data/client/query-keys'

export interface PrimeCacheProps {
  client: QueryClient
  boot: Bootstrap
}

/** Rozkłada odpowiedź /bootstrap do pamięci zapytań, pod te same klucze co pojedyncze endpointy. */
export function primeCache(props: PrimeCacheProps) {
  const { client, boot } = props

  client.setQueryData(accountKeys.me, boot.user)
  client.setQueryData(settingsKeys.all, boot.settings)
  client.setQueryData(taskTypeKeys.all, boot.taskTypes)
  client.setQueryData(storyPointKeys.scale, boot.scale)
  client.setQueryData(projectKeys.all, boot.projects)
  client.setQueryData(templateKeys.all, boot.templates)
  client.setQueryData(entryKeys.day(boot.today), boot.entries)
  client.setQueryData(entryKeys.paused, boot.paused)
  client.setQueryData(entryKeys.running, boot.running)
  client.setQueryData(workspaceKeys.state, boot.workspaces)
  client.setQueryData(workspaceKeys.elsewhere, boot.runningElsewhere)
  setCurrentUser({ user: boot.user })
}

/**
 * Start panelu: jedno żądanie zamiast ośmiu. Ekrany czytają potem dane zwykłymi zapytaniami,
 * które trafiają w gotową pamięć. Gdy /bootstrap zawiedzie, panel i tak się otwiera,
 * a każde zapytanie pobiera swoje dane samo (jak wcześniej).
 */
export function useBootstrap() {
  const client = useQueryClient()

  return useQuery({
    queryKey: appKeys.bootstrap,
    staleTime: Infinity,
    gcTime: Infinity,
    retry: 0,
    queryFn: async () => {
      const result = await appApi.bootstrap()
      if (!result.ok) {
        return false
      }

      primeCache({ client, boot: result.value })

      return true
    },
  })
}
