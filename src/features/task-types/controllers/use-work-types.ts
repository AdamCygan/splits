import { useApplyMutation } from '#/features/workspaces/controllers/use-apply-mutation'
import { useCurrentUser } from '#/features/auth/data/client/session'
import { FREE_LIMITS, hasProAccess } from '#/features/billing/domain/plans'
import {
  markSetupStep,
  SetupStep,
} from '#/features/settings/controllers/setup-progress'
import { useMessages } from '#/i18n/context'
import { appMessages } from '#/i18n/messages/app'
import { settingsMessages } from '#/i18n/messages/settings'
import { useApplyArchive } from '#/features/workspaces/controllers/use-apply-archive'
import { taskTypesApi } from '../data/client/api'
import type { TaskType, TaskTypeInput } from '../data/dto'
import { ApplyKind } from '#/features/workspaces/domain/workspaces'
import { taskTypeKeys } from '#/features/task-types/data/client/query-keys'

/** Archiwizacja rodzajów pracy i limit własnych rodzajów w planie Free. */
export function useWorkTypes() {
  const messages = useMessages({ dictionary: settingsMessages }).workTypes
  const limited = !hasProAccess({ user: useCurrentUser() })
  const archive = useApplyArchive({
    kind: ApplyKind.WorkTypes,
    setArchived: taskTypesApi.setArchived,
    options: {
      invalidate: taskTypeKeys.all,
      messages,
    },
  })

  const atLimit = (customCount: number) =>
    limited && customCount >= FREE_LIMITS.customWorkTypes

  return {
    archive,
    /** Czy plan Free nie pozwala dodać kolejnego własnego rodzaju pracy. */
    atLimit,
  }
}

export interface SaveWorkTypeOptions {
  /** Edytowany rodzaj pracy albo null dla nowego. */
  type: TaskType | null
  onSaved: () => void
}

/** Zapis rodzaju pracy (nowy albo zmiana); krok konfiguracji „rodzaje pracy” zaliczony. */
export function useSaveWorkType(props: SaveWorkTypeOptions) {
  const { type, onSaved } = props

  const messages = useMessages({ dictionary: settingsMessages }).workTypes
  const app = useMessages({ dictionary: appMessages })

  const successMessage = type ? app.status.saved : messages.created

  return useApplyMutation({
    kind: ApplyKind.WorkTypes,
    callback: (input: TaskTypeInput, apply) => {
      const request = type
        ? taskTypesApi.update(type.id, input, apply)
        : taskTypesApi.create(input, apply)

      return request
    },
    options: {
      invalidate: [taskTypeKeys.all],
      success: successMessage,
      onSuccess: () => {
        markSetupStep({ step: SetupStep.WorkTypes })
        onSaved()
      },
    },
  })
}
