import type { QueryKey } from '@tanstack/react-query'
import { fmt } from '#/i18n/format'
import type { R } from '#/shared/data/http'
import type { ApplyKind } from '../domain/workspaces'
import { useApplyMutation } from './use-apply-mutation'
import type { ApplyTo } from '#/shared/domain/apply'

interface Named {
  id: string
  name: string
}

export interface ApplyArchiveOptions {
  invalidate: QueryKey
  messages: { archived: string; restored: string }
}

export interface ApplyArchiveProps<TData> {
  kind: ApplyKind
  setArchived: (id: string, archived: boolean, apply?: ApplyTo) => R<TData>
  options: ApplyArchiveOptions
}

/**
 * Archiwizacja i przywracanie (rodzaje pracy, statusy), które mogą trafić do wszystkich
 * przestrzeni: jak useArchive, ale najpierw ustala, gdzie zastosować zmianę.
 */
export function useApplyArchive<TData>({
  kind,
  setArchived,
  options,
}: ApplyArchiveProps<TData>) {
  const mutation = useApplyMutation({
    kind,
    callback: ({ id, archived }: Named & { archived: boolean }, apply) =>
      setArchived(id, archived, apply),
    options: {
      invalidate: [options.invalidate],
      success: (_result, change) =>
        fmt({
          template: change.archived
            ? options.messages.archived
            : options.messages.restored,
          variables: { name: change.name },
        }),
    },
  })

  const archive = ({ id, name }: Named) =>
    mutation.mutate({ id, name, archived: true })
  const restore = ({ id, name }: Named) =>
    mutation.mutate({ id, name, archived: false })

  return {
    pending: mutation.isPending,
    archive,
    restore,
  }
}
