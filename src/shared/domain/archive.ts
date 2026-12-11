interface Archivable {
  id: string
  archivedAt: string | null
}

export interface SplitArchivedProps<TItem extends Archivable> {
  items: ReadonlyArray<TItem>
}

/** Aktywne i zarchiwizowane pozycje listy (rodzaje pracy, projekty, statusy). */
export function splitArchived<TItem extends Archivable>({
  items,
}: SplitArchivedProps<TItem>) {
  const active = items.filter((archivable) => !archivable.archivedAt)
  const archived = items.filter((archivable) => archivable.archivedAt)

  return {
    active,
    archived,
  }
}

export interface SelectableProps<TItem extends Archivable> {
  items: ReadonlyArray<TItem>
  currentId?: string | null
}

/**
 * Pozycje do wyboru w formularzu: aktywne plus ta, którą edytowany wpis już ma
 * (zarchiwizowany projekt nie znika z edycji starego wpisu).
 */
export const selectable = <TItem extends Archivable>({
  items,
  currentId,
}: SelectableProps<TItem>) =>
  items.filter((archivable) => {
    const noArchivedAtOrIsCurrent =
      !archivable.archivedAt || archivable.id === currentId

    return noArchivedAtOrIsCurrent
  })
