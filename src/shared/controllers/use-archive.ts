import type { QueryKey } from '@tanstack/react-query'
import type { R } from '#/shared/data/http'
import { fmt } from '#/i18n/format'
import { useDataMutation } from '../data/mutations'

interface Named {
  id: string
  name: string
}

export interface ArchiveOptions {
  invalidate: QueryKey
  messages: { archived: string; restored: string }
}

export interface ArchiveProps<TData> {
  setArchived: (id: string, archived: boolean) => R<TData>
  options: ArchiveOptions
}

/**
 * Archiwizacja i przywracanie pozycji ustawień (rodzaje pracy, projekty, statusy):
 * jedna mutacja z odświeżeniem listy i komunikatem „Zarchiwizowano/Przywrócono {name}”.
 */
export function useArchive<TData>({
  setArchived,
  options,
}: ArchiveProps<TData>) {
  const mutation = useDataMutation({
    callback: ({ id, archived }: Named & { archived: boolean }) =>
      setArchived(id, archived),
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
