import { useApplyMutation } from '#/features/workspaces/controllers/use-apply-mutation'
import { useMessages } from '#/i18n/context'
import { appMessages } from '#/i18n/messages/app'
import { settingsMessages } from '#/i18n/messages/settings'
import {
  markSetupStep,
  SetupStep,
} from '#/features/settings/controllers/setup-progress'
import { sprintsApi } from '../data/client/api'
import type { Sprint, SprintInput } from '../data/dto'
import { ApplyKind } from '#/features/workspaces/domain/workspaces'
import { sprintKeys } from '#/features/sprints/data/client/query-keys'

/** Zapis kadencji sprintów (albo jej wyłączenie, gdy null). */
export function useSaveCadence() {
  const messages = useMessages({ dictionary: settingsMessages }).sprints
  const app = useMessages({ dictionary: appMessages })

  return useApplyMutation({
    kind: ApplyKind.Sprints,
    callback: sprintsApi.setCadence,
    options: {
      invalidate: [sprintKeys.cadence, sprintKeys.all],
      success: (result) => {
        const savedLabel = result ? messages.scheduleSaved : app.status.saved

        return savedLabel
      },
      onSuccess: () => markSetupStep({ step: SetupStep.Sprints }),
    },
  })
}

export interface RemoveSprintProps {
  onRemoved: () => void
}

/** Usunięcie sprintu z listy. */
export function useRemoveSprint(props: RemoveSprintProps) {
  const { onRemoved } = props

  const messages = useMessages({ dictionary: settingsMessages }).sprints

  return useApplyMutation({
    kind: ApplyKind.Sprints,
    callback: (id: string, apply) => sprintsApi.remove(id, apply),
    options: {
      invalidate: [sprintKeys.all],
      success: messages.deleted,
      onSuccess: onRemoved,
    },
  })
}

export interface SaveSprintOptions {
  /** Edytowany sprint albo null dla nowego. */
  sprint: Sprint | null
  onSaved: () => void
}

/** Zapis sprintu: nowy albo zmiana istniejącego. */
export function useSaveSprint(props: SaveSprintOptions) {
  const { sprint, onSaved } = props

  const messages = useMessages({ dictionary: settingsMessages }).sprints
  const app = useMessages({ dictionary: appMessages })

  const successMessage = sprint ? app.status.saved : messages.created

  return useApplyMutation({
    kind: ApplyKind.Sprints,
    callback: (input: SprintInput, apply) => {
      const request = sprint
        ? sprintsApi.update(sprint.id, input, apply)
        : sprintsApi.create(input, apply)

      return request
    },
    options: {
      invalidate: [sprintKeys.all],
      success: successMessage,
      onSuccess: onSaved,
    },
  })
}
