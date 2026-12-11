import { fmt } from '#/i18n/format'
import type { R } from '#/shared/data/http'
import type { ApplyKind } from '../domain/workspaces'
import { useApplyMutation } from './use-apply-mutation'
import type { ApplyTo } from '#/shared/domain/apply'
import type {
  ArchiveChange,
  ArchiveOptions,
} from '#/shared/controllers/use-archive'
import type { Named } from '#/shared/domain/named'

export interface ApplyArchiveProps<TData> {
  kind: ApplyKind
  setArchived: (id: string, archived: boolean, apply?: ApplyTo) => R<TData>
  options: ArchiveOptions
}

/**
 * Archiwizacja i przywracanie (rodzaje pracy, statusy), które mogą trafić do wszystkich
 * przestrzeni: jak useArchive, ale najpierw ustala, gdzie zastosować zmianę.
 */
export function useApplyArchive<TData>(props: ApplyArchiveProps<TData>) {
  const { kind, setArchived, options } = props

  const mutation = useApplyMutation({
    kind,
    callback: ({ id, archived }: ArchiveChange, apply) =>
      setArchived(id, archived, apply),
    options: {
      invalidate: [options.invalidate],
      success: (_result, change) => {
        const toastTemplate = change.archived
          ? options.messages.archived
          : options.messages.restored

        return fmt({
          template: toastTemplate,
          variables: { name: change.name },
        })
      },
    },
  })

  const archive = (props: Named) => {
    const { id, name } = props

    return mutation.mutate({ id, name, archived: true })
  }

  const restore = (props: Named) => {
    const { id, name } = props

    return mutation.mutate({ id, name, archived: false })
  }

  return {
    pending: mutation.isPending,
    archive,
    restore,
  }
}
