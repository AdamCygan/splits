import { entriesApi } from '../data/client/api'
import { useDataMutation } from '#/shared/data/mutations'
import { entryKeys } from '#/features/time-entries/data/client/query-keys'

export interface NoteUpdate {
  id: string
  note: string
}

/** Zapis samej notatki wpisu (odhaczony checkbox na liście albo na stronie zadania). */
export function useUpdateNote() {
  return useDataMutation({
    callback: (props: NoteUpdate) => {
      const { id, note } = props

      return entriesApi.updateNote(id, note)
    },
    options: { invalidate: [entryKeys.all] },
  })
}
