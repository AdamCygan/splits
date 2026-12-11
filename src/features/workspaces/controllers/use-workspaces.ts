import { useCallback, useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { QueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { appApi } from '#/features/app/data/client/api'
import { primeCache } from '#/features/app/data/client/bootstrap'
import { useCurrentUser } from '#/features/auth/data/client/session'
import { FREE_LIMITS, hasProAccess } from '#/features/billing/domain/plans'
import { settingsQuery } from '#/features/settings/data/client/queries'
import { useI18n, useMessages } from '#/i18n/context'
import { fmt } from '#/i18n/format'
import { workspacesMessages } from '#/i18n/messages/workspaces'
import { unwrap } from '#/lib/api-client'
import { useErrorText } from '#/lib/use-error-text'
import { useDataMutation } from '#/shared/data/mutations'
import { todayIn } from '#/shared/domain/dates'
import { workspacesApi } from '../data/client/api'
import type {
  Workspace,
  WorkspaceCreateInput,
  WorkspaceInput,
  WorkspacePrefs,
  WorkspaceState,
} from '../data/dto'
import { runningElsewhereQuery, workspacesQuery } from '../data/client/queries'
import { runningQuery } from '#/features/time-entries/data/client/queries'
import {
  shouldAskToday,
  workspaceForDigit,
  workspaceDisplayName,
  workspaceShortcut,
} from '../domain/workspaces'
import type { CopyKind } from '../domain/workspaces'
import { workspaceKeys } from '#/features/workspaces/data/client/query-keys'

/** Klucze, które przeżywają zmianę przestrzeni (konto i sam start panelu). */
const KEEP = new Set(['me', 'bootstrap', 'workspaces'])
const CHANNEL = 'timeblame:workspace'
const PICKED_KEY = 'tb:workspace-picked-on'

/** Przestrzenie konta i bieżąca (z /bootstrap, bez osobnego żądania). */
export function useWorkspaces() {
  const { data } = useQuery(workspacesQuery)
  const { locale } = useI18n()
  const items = useMemo(
    () =>
      (data?.items ?? []).map((workspace) => ({
        ...workspace,
        name: workspaceDisplayName({ name: workspace.name, locale }),
      })),
    [data?.items, locale],
  )
  const current =
    items.find((item) => item.id === data?.current) ?? items[0] ?? null
  const isPro = hasProAccess({ user: useCurrentUser() })

  const stateValue = data ?? null
  const prefs = data?.prefs ?? { apply: {}, askDaily: true }
  const canCreate = isPro || items.length < FREE_LIMITS.workspaces
  const shortcutOf = (id: string) =>
    workspaceShortcut({
      index: items.findIndex((workspace) => workspace.id === id),
    })

  return {
    state: stateValue,
    items,
    current,
    prefs,
    /** Plan Free ma jedną przestrzeń: nowa prowadzi do planu Pro. */
    canCreate,
    shortcutOf,
  }
}

interface LoadWorkspaceProps {
  client: QueryClient
  state: WorkspaceState
}

/**
 * Po zmianie przestrzeni: dane poprzedniej znikają z pamięci, a start panelu (/bootstrap)
 * wypełnia ją danymi nowej. Ekrany przerysowują się (klucz = id przestrzeni w układzie panelu).
 */
async function loadWorkspace(props: LoadWorkspaceProps) {
  const { client, state } = props

  await client.cancelQueries()
  client.removeQueries({
    predicate: (cachedQuery) => !KEEP.has(String(cachedQuery.queryKey[0])),
  })
  const boot = await appApi.bootstrap()
  if (boot.ok) {
    primeCache({ client, boot: boot.value })
  }

  client.setQueryData(workspaceKeys.state, state)
}

interface MarkPickedProps {
  day: string
}

function markPicked(props: MarkPickedProps) {
  const { day } = props

  try {
    localStorage.setItem(PICKED_KEY, day)
  } catch {
    // Bez localStorage (tryb prywatny): zapytamy przy następnym wejściu.
  }
}

function pickedOn() {
  try {
    return localStorage.getItem(PICKED_KEY)
  } catch {
    return null
  }
}

function useToday() {
  const { data } = useQuery(settingsQuery)

  return todayIn({ timeZone: data?.timezone })
}

/** Przełączenie przestrzeni (menu, skrót, paleta, okno na start dnia). */
export function useSwitchWorkspace() {
  const client = useQueryClient()
  const messages = useMessages({ dictionary: workspacesMessages })
  const errorText = useErrorText()
  const today = useToday()

  return useCallback(
    async (workspace: Workspace) => {
      markPicked({ day: today })
      const current = client.getQueryData<WorkspaceState>(workspaceKeys.state)
      const wasCurrent = current?.current === workspace.id
      if (wasCurrent) {
        return true
      }

      const result = await workspacesApi.setCurrent(workspace.id)
      if (!result.ok) {
        toast.error(errorText(result.error))

        return false
      }

      await loadWorkspace({ client, state: result.value })
      broadcast({ id: workspace.id })
      toast.success(
        fmt({
          template: messages.switched,
          variables: { name: workspace.name },
        }),
      )

      return true
    },
    [client, errorText, messages.switched, today],
  )
}

interface BroadcastProps {
  id: string
}

function broadcast(props: BroadcastProps) {
  const { id } = props

  const lacksBroadcast = typeof BroadcastChannel === 'undefined'
  if (lacksBroadcast) {
    return
  }

  const channel = new BroadcastChannel(CHANNEL)

  channel.postMessage({ id })
  channel.close()
}

/**
 * Inna karta tej przeglądarki zmieniła przestrzeń (ciasteczko jest wspólne): ta karta też
 * przechodzi na nią, żeby nie zapisać czegoś w złej przestrzeni.
 */
export function useWorkspaceTabsSync() {
  const client = useQueryClient()

  useEffect(() => {
    const lacksBroadcast = typeof BroadcastChannel === 'undefined'
    if (lacksBroadcast) {
      return
    }

    const channel = new BroadcastChannel(CHANNEL)

    channel.onmessage = () => {
      void unwrap({ promise: workspacesApi.state() }).then((state) =>
        loadWorkspace({ client, state }),
      )
    }

    return () => channel.close()
  }, [client])
}

/** Alt+Shift+1…9: przełącza na przestrzeń o tym numerze na liście. */
export function useWorkspaceShortcuts() {
  const { items } = useWorkspaces()
  const switchTo = useSwitchWorkspace()

  useEffect(() => {
    const onKey = (keyboardEvent: KeyboardEvent) => {
      const isNotSwitchShortcut =
        !keyboardEvent.altKey ||
        !keyboardEvent.shiftKey ||
        keyboardEvent.ctrlKey ||
        keyboardEvent.metaKey
      if (isNotSwitchShortcut) {
        return
      }

      const match = /^Digit([1-9])$/.exec(keyboardEvent.code)
      if (!match) {
        return
      }

      const target = workspaceForDigit({ list: items, digit: Number(match[1]) })
      if (!target) {
        return
      }

      keyboardEvent.preventDefault()
      void switchTo(target)
    }

    window.addEventListener('keydown', onKey)

    return () => window.removeEventListener('keydown', onKey)
  }, [items, switchTo])
}

/**
 * Okno „W czym dziś pracujesz?”: przy pierwszym wejściu danego dnia, gdy są co najmniej
 * dwie przestrzenie i użytkownik tego nie wyłączył.
 */
export function useDailyPicker() {
  const { items, current, prefs } = useWorkspaces()
  const today = useToday()
  const switchTo = useSwitchWorkspace()
  const savePrefs = useSavePrefs()
  const [dismissed, setDismissed] = useState(false)
  const [dontAsk, setDontAsk] = useState(false)
  const open =
    !dismissed &&
    shouldAskToday({
      input: {
        workspaceCount: items.length,
        askDaily: prefs.askDaily,
        pickedOn: pickedOn(),
        today,
      },
    })

  const finish = () => {
    markPicked({ day: today })
    setDismissed(true)

    if (dontAsk) {
      savePrefs.mutate({ askDaily: false })
    }
  }

  const pick = (workspace: Workspace) => {
    finish()
    void switchTo(workspace)
  }

  return {
    open,
    items,
    current,
    dontAsk,
    setDontAsk,
    pick,
    close: finish,
  }
}

export function useSavePrefs() {
  const client = useQueryClient()

  return useDataMutation({
    callback: (input: Partial<WorkspacePrefs>) => workspacesApi.prefs(input),
    options: {
      invalidate: [],
      onSuccess: (state) => client.setQueryData(workspaceKeys.state, state),
    },
  })
}

/** Akcje strony Ustawienia → Przestrzenie. */
interface WorkspaceUpdate {
  id: string
  input: WorkspaceInput
}

interface WorkspaceCopy {
  to: Workspace
  from: string
  kinds: Array<CopyKind>
}

export function useWorkspaceActions() {
  const messages = useMessages({ dictionary: workspacesMessages }).settings
  const client = useQueryClient()
  const switchTo = useSwitchWorkspace()
  const { items, current } = useWorkspaces()
  const refresh = [workspaceKeys.state]

  const create = useDataMutation({
    callback: (input: WorkspaceCreateInput) => workspacesApi.create(input),
    options: {
      invalidate: refresh,
      success: (workspace) =>
        fmt({
          template: messages.created,
          variables: { name: workspace.name },
        }),
    },
  })
  const update = useDataMutation({
    callback: (props: WorkspaceUpdate) => {
      const { id, input } = props

      return workspacesApi.update(id, input)
    },
    options: { invalidate: refresh, success: messages.saved },
  })
  const remove = useDataMutation({
    callback: (workspace: Workspace) => workspacesApi.remove(workspace.id),
    options: {
      invalidate: [],
      success: (_result, workspace) =>
        fmt({
          template: messages.deleted,
          variables: { name: workspace.name },
        }),
      onSuccess: (_result, workspace) => {
        // Usunięta była bieżąca: serwer wraca do pierwszej, więc ładujemy ją od nowa.
        const deletedCurrent = workspace.id === current?.id
        if (deletedCurrent) {
          void unwrap({ promise: workspacesApi.state() }).then((state) =>
            loadWorkspace({ client, state }),
          )
        } else {
          void client.invalidateQueries({ queryKey: workspaceKeys.state })
        }
      },
    },
  })
  const reorder = useDataMutation({
    callback: (ids: Array<string>) => workspacesApi.reorder(ids),
    options: { invalidate: refresh },
  })
  const copy = useDataMutation({
    callback: (props: WorkspaceCopy) => {
      const { to, from, kinds } = props

      return workspacesApi.copy(to.id, { from, copy: kinds })
    },
    options: {
      invalidate: [],
      success: (_result, workspaceCopy) =>
        fmt({
          template: messages.copied,
          variables: { name: workspaceCopy.to.name },
        }),
      onSuccess: (_result, workspaceCopy) => {
        // Kopia do bieżącej przestrzeni: odświeżamy jej dane.
        const copiedToCurrent = workspaceCopy.to.id === current?.id
        if (copiedToCurrent) {
          const state = client.getQueryData<WorkspaceState>(workspaceKeys.state)
          if (state) {
            void loadWorkspace({ client, state })
          }
        }
      },
    },
  })

  const move = (id: string, delta: -1 | 1) => {
    const ids = items.map((item) => item.id)
    const from = ids.indexOf(id)
    const to = from + delta
    const isOutOfRange = from < 0 || to < 0 || to >= ids.length
    if (isOutOfRange) {
      return
    }

    ids.splice(to, 0, ...ids.splice(from, 1))
    reorder.mutate(ids)
  }

  return { create, update, remove, copy, move, switchTo }
}

/**
 * Timer z innej przestrzeni (jeden timer na konto): jego przestrzeń, wpis i przejście tam.
 * null, gdy timera nie ma albo właśnie ruszył timer w bieżącej przestrzeni.
 */
export function useRunningElsewhere() {
  const { items } = useWorkspaces()
  const switchTo = useSwitchWorkspace()
  const elsewhere = useQuery(runningElsewhereQuery).data ?? null
  const runningHere = useQuery(runningQuery).data
  const workspace = items.find((item) => item.id === elsewhere?.workspaceId)
  const hasNoNotice = !elsewhere || !workspace || runningHere
  if (hasNoNotice) {
    return null
  }

  const go = () => void switchTo(workspace)

  return {
    workspace,
    entry: elsewhere.entry,
    go,
  }
}
