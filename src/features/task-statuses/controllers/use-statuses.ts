import { useApplyMutation } from '#/features/workspaces/controllers/use-apply-mutation'
import { FREE_LIMITS } from '#/features/billing/domain/plans'
import { useFreePlan } from '#/features/billing/controllers/use-free-plan'
import { useMessages } from '#/i18n/context'
import { fmt } from '#/i18n/format'
import { appMessages } from '#/i18n/messages/app'
import { settingsMessages } from '#/i18n/messages/settings'
import { useApplyArchive } from '#/features/workspaces/controllers/use-apply-archive'
import { useDataMutation } from '#/shared/data/mutations'
import { statusesApi } from '../data/client/api'
import type { TaskStatus, TaskStatusInput } from '../data/dto'
import { ApplyKind } from '#/features/workspaces/domain/workspaces'
import type { Named } from '#/shared/domain/named'
import { taskStatusKeys } from '#/features/task-statuses/data/client/query-keys'

export interface StatusesProps {
  activeCount: number
}

/** Kolejność, domyślny status, archiwizacja i limit planu Free dla listy statusów. */
export function useStatuses(props: StatusesProps) {
  const { activeCount } = props

  const messages = useMessages({ dictionary: settingsMessages }).statuses
  const reorder = useDataMutation({
    callback: (ids: Array<string>) => statusesApi.reorder(ids),
    options: { invalidate: [taskStatusKeys.all] },
  })
  const makeDefault = useApplyMutation({
    kind: ApplyKind.Statuses,
    callback: ({ id }: Named, apply) => statusesApi.setDefault(id, apply),
    options: {
      invalidate: [taskStatusKeys.all],
      success: (_result, status) =>
        fmt({
          template: messages.defaultSet,
          variables: { name: status.name },
        }),
    },
  })
  const archive = useApplyArchive({
    kind: ApplyKind.Statuses,
    setArchived: statusesApi.setArchived,
    options: {
      invalidate: taskStatusKeys.all,
      messages,
    },
  })
  const atLimit = useFreePlan() && activeCount >= FREE_LIMITS.statuses

  return { reorder, makeDefault, archive, atLimit }
}

export interface SaveStatusOptions {
  /** Edytowany status albo null dla nowego. */
  status: TaskStatus | null
  onSaved: () => void
}

/** Zapis statusu: nowy albo zmiana istniejącego. */
export function useSaveStatus(props: SaveStatusOptions) {
  const { status, onSaved } = props

  const messages = useMessages({ dictionary: settingsMessages }).statuses
  const app = useMessages({ dictionary: appMessages })

  const successMessage = status ? app.status.saved : messages.created

  return useApplyMutation({
    kind: ApplyKind.Statuses,
    callback: (input: TaskStatusInput, apply) => {
      const request = status
        ? statusesApi.update(status.id, input, apply)
        : statusesApi.create(input, apply)

      return request
    },
    options: {
      invalidate: [taskStatusKeys.all],
      success: successMessage,
      onSuccess: onSaved,
    },
  })
}
