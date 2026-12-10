import { APPLY_KINDS, applyPreference } from '../domain/workspaces'
import type { ApplyKind } from '../domain/workspaces'
import { useSavePrefs, useWorkspaces } from './use-workspaces'
import type { ApplyPreference } from '#/shared/domain/apply'

/** Ustawienia: gdzie trafia każdy rodzaj zmian i czy pytać o przestrzeń na start dnia. */
export function useApplyPreferences() {
  const { prefs } = useWorkspaces()
  const save = useSavePrefs()

  const rows = APPLY_KINDS.map((kind) => ({
    kind,
    value: applyPreference({ prefs: prefs.apply, kind }),
  }))
  const set = (kind: ApplyKind, value: ApplyPreference) =>
    save.mutate({ apply: { [kind]: value } })
  const setAskDaily = (askDaily: boolean) => save.mutate({ askDaily })

  return {
    rows,
    set,
    askDaily: prefs.askDaily,
    setAskDaily,
    saving: save.isPending,
  }
}
