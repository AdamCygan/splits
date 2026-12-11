import {
  useSwitchWorkspace,
  useWorkspaces,
} from '#/features/workspaces/controllers/use-workspaces'
import { openNewWorkspace } from '#/features/workspaces/controllers/open-workspace-dialog'
import { workspacesMessages } from '#/i18n/messages/workspaces'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { entriesApi } from '#/features/time-entries/data/client/api'
import { addDays, todayIn } from '#/shared/domain/dates'
import { aggregateTasks } from '#/features/tasks/domain/task-groups'
import { signOut, useCurrentUser } from '#/features/auth/data/client/session'
import { hasProAccess } from '#/features/billing/domain/plans'
import { settingsQuery } from '#/features/settings/data/client/queries'
import { sprintsQuery } from '#/features/sprints/data/client/queries'
import { taskTypesQuery } from '#/features/task-types/data/client/queries'
import { templatesQuery } from '#/features/templates/data/client/queries'
import {
  useEndBreak,
  useStartBreak,
} from '#/features/breaks/controllers/use-breaks'
import {
  usePauseTimer,
  useResumeTask,
  useStopTimer,
} from '#/features/time-entries/controllers/use-timer'
import {
  pausedQuery,
  rangeEntriesQuery,
  runningQuery,
} from '#/features/time-entries/data/client/queries'
import { runningBreakQuery } from '#/features/breaks/data/client/queries'
import { useFormat, useI18n, useMessages } from '#/i18n/context'
import { appMessages } from '#/i18n/messages/app'
import { settingsMessages } from '#/i18n/messages/settings'
import { unwrap } from '#/lib/api-client'
import { setClock } from '#/lib/clock'
import { currentSprint } from '#/features/sprints/domain/sprints'
import { modifierKey } from '#/lib/platform'
import { setTheme } from '#/lib/theme'
import {
  buildCommands,
  matchesWords,
  orderResults,
  queryWords,
  taskCommand,
  typedCommands,
} from './commands'
import type { Command, PaletteContext } from './commands'
import { OPEN_EVENT } from '../domain/open'
import { feedbackMessages } from '#/i18n/messages/feedback'
import { Group } from '#/features/commands/controllers/commands'
import { entryKeys } from '#/features/time-entries/data/client/query-keys'

/** Aktywna opcja zapamiętana razem z listą wyników, do której należy. */
interface Selection {
  key: string
  index: number
}

type IndexUpdate = number | ((index: number) => number)

/** Klawisze, które paleta obsługuje sama (reszta trafia do pola wyszukiwania). */
enum PaletteKey {
  ArrowDown = 'ArrowDown',
  ArrowUp = 'ArrowUp',
  Enter = 'Enter',
}

const paletteKeys = new Set<string>(Object.values(PaletteKey))

const isPaletteKey = (key: string): key is PaletteKey => paletteKeys.has(key)

/**
 * ViewModel palety poleceń: otwieranie (Ctrl/⌘+K, zdarzenie z menu), zapytanie
 * z opóźnieniem do wyszukiwarki na serwerze, dane i akcje dla modelu, wyniki, aktywna
 * opcja i obsługa klawiatury. Co jest poleceniem, decyduje `model.ts`.
 */
export function useCommandPaletteViewModel() {
  const messages = useMessages({ dictionary: appMessages })
  const settingsText = useMessages({ dictionary: settingsMessages })
  const feedbackText = useMessages({ dictionary: feedbackMessages })
  const format = useFormat()
  const { locale, setLocale } = useI18n()
  const navigate = useNavigate()
  const user = useCurrentUser()
  const [open, setOpen] = useState(false)
  const [help, setHelp] = useState(false)
  const [query, setQuery] = useState('')
  const [debounced, setDebounced] = useState('')
  const [selection, setSelection] = useState<Selection>({ key: '', index: 0 })
  const listId = useId()
  const listRef = useRef<HTMLUListElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  // Po uruchomieniu polecenia fokus zostaje tam, gdzie je ustawi (np. pole tytułu),
  // zamiast wracać na element sprzed otwarcia palety.
  const ranRef = useRef(false)

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      const isPaletteShortcut =
        (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k'
      if (isPaletteShortcut) {
        event.preventDefault()
        setOpen((currentOpen) => !currentOpen)
      }
    }

    const onOpen = () => setOpen(true)

    window.addEventListener('keydown', onKey)
    window.addEventListener(OPEN_EVENT, onOpen)

    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener(OPEN_EVENT, onOpen)
    }
  }, [])

  useEffect(() => {
    const id = setTimeout(() => setDebounced(query.trim()), 150)

    return () => clearTimeout(id)
  }, [query])

  // Dane: część tylko przy otwartej palecie, wyszukiwanie od 2 znaków.
  const settings = useQuery(settingsQuery).data
  const today = todayIn({ timeZone: settings?.timezone })
  const types = useQuery(taskTypesQuery).data ?? []
  const templates = useQuery(templatesQuery).data ?? []
  const sprints = useQuery(sprintsQuery).data ?? []
  const running = useQuery({ ...runningQuery, enabled: open }).data ?? null
  const paused = useQuery({ ...pausedQuery, enabled: open }).data ?? []
  const runningBreak =
    useQuery({ ...runningBreakQuery, enabled: open }).data ?? null
  const recent = useQuery({
    ...rangeEntriesQuery({
      from: addDays({ value: today, days: -29 }),
      to: today,
    }),
    enabled: open,
  }).data
  const typed = query.trim()
  // Wyniki z serwera tylko dla bieżącego tekstu: przy szybkim pisaniu i Enterze przed końcem
  // opóźnienia stare wyniki (np. z poprzedniego otwarcia) nie mogą uruchomić złego zadania.
  const searching = debounced.length >= 2 && debounced === typed
  const hasOpenAndHasSearching = open && searching

  const found = useQuery({
    queryKey: entryKeys.searchAll(debounced),
    queryFn: () => unwrap({ promise: entriesApi.searchAll(debounced) }),
    enabled: hasOpenAndHasSearching,
    staleTime: 30_000,
  })

  const pause = usePauseTimer()
  const stop = useStopTimer()
  const resume = useResumeTask()
  const startBreak = useStartBreak()
  const endBreak = useEndBreak()
  const workspaces = useWorkspaces()
  const switchWorkspace = useSwitchWorkspace()
  const workspaceText = useMessages({ dictionary: workspacesMessages })

  const context: PaletteContext = {
    text: messages,
    settingsText,
    feedbackLabel: feedbackText.open,
    workspaces: {
      items: workspaces.items.map((item) => ({
        id: item.id,
        name: item.name,
        shortcut: workspaces.shortcutOf(item.id),
      })),
      currentId: workspaces.current?.id ?? null,
      switchLabel: workspaceText.palette.switchTo,
      createLabel: workspaceText.palette.create,
    },
    locale,
    today,
    isPro: hasProAccess({ user }),
    running,
    paused,
    runningBreak,
    templates,
    currentSprint: currentSprint({ sprints, today }),
    typeOf: (id) => types.find((type) => type.id === id),
    formatMinutes: format.minutes,
    formatDay: (date) => format.day(date),
    actions: {
      go: (to, search) => void navigate({ to, search } as never),
      pause: (entry) => pause.mutate(entry.id),
      stop: (entry) => stop.mutate(entry.id),
      resume: (entry) => resume.mutate(entry.id),
      startBreak: () => startBreak.mutate(),
      endBreak: (id) => endBreak.mutate({ id, resume: true }),
      setTheme: (theme) => setTheme({ theme }),
      setClock,
      setLocale: (nextLocale) => void setLocale(nextLocale),
      signOut: () => void signOut().then(() => navigate({ to: '/login' })),
      showShortcuts: () => setHelp(true),
      switchWorkspace: (id) => {
        const target = workspaces.items.find((item) => item.id === id)
        if (target) {
          void switchWorkspace(target)
        }
      },
      newWorkspace: () => {
        const canCreateWorkspace = workspaces.canCreate

        if (canCreateWorkspace) {
          openNewWorkspace()

          return
        }

        void navigate({ to: '/app/settings/plan' })
      },
    },
  }

  // Zadania: bez tekstu 5 ostatnich z 30 dni, z tekstem wyniki z całej historii (serwer).
  const recentTasks = useMemo(
    () => aggregateTasks({ entries: recent ?? [] }).slice(0, 5),
    [recent],
  )
  const words = queryWords({ typed })
  const taskResults: Array<Command> = searching
    ? (found.data ?? []).map((result) =>
        taskCommand({
          context,
          entry: result.entry,
          group: Group.Found,
          meta: {
            minutes: result.workedMinutes,
            finished: result.finished,
            running: result.running,
            snippet: result.snippet,
          },
        }),
      )
    : typed
      ? []
      : recentTasks.map((task) =>
          taskCommand({ context, entry: task.latest, group: Group.Tasks }),
        )
  const results = orderResults({
    list: [
      ...taskResults,
      ...buildCommands({ context }).filter((command) =>
        matchesWords({ command, words }),
      ),
      ...typedCommands({ context, typed }),
    ],
  })

  // Nowa lista wyników (albo ponowne otwarcie) zaczyna od pierwszej opcji już w tym samym
  // renderze, a nie dopiero po efekcie: Enter wciśnięty w międzyczasie nie trafi w starą pozycję.
  const resultKey = `${open}|${results.map((command) => command.id).join('|')}`
  const isSameResults = selection.key === resultKey

  const active = isSameResults ? selection.index : 0

  const setActive = (next: IndexUpdate) => {
    const isNextFunction = typeof next === 'function'

    const nextIndex = isNextFunction ? next(active) : next

    return setSelection({
      key: resultKey,
      index: nextIndex,
    })
  }

  useEffect(() => {
    listRef.current
      ?.querySelector(`[data-index="${active}"]`)
      ?.scrollIntoView({ block: 'nearest' })
  }, [active])

  const close = () => {
    setOpen(false)
    setQuery('')
    setDebounced('')
    setHelp(false)
  }

  const run = (command: Command | undefined, alternative = false) => {
    if (!command) {
      return
    }

    const isShortcutsCommand = command.id === 'shortcuts'
    if (isShortcutsCommand) {
      setHelp(true)

      return
    }

    ranRef.current = true
    close()
    const alternativeRun = alternative ? command.alt : undefined
    if (alternativeRun) {
      alternativeRun()
    } else {
      command.run()
    }
  }

  /** Rejestr klawiszy palety: strzałki przesuwają aktywną opcję, Enter ją uruchamia (Ctrl/⌘+Enter: druga akcja). */
  const keyActions: Record<PaletteKey, (event: KeyboardEvent) => void> = {
    [PaletteKey.ArrowDown]: () =>
      setActive((currentActive) =>
        Math.min(results.length - 1, currentActive + 1),
      ),
    [PaletteKey.ArrowUp]: () =>
      setActive((currentActive) => Math.max(0, currentActive - 1)),
    [PaletteKey.Enter]: (event) => {
      const hasCtrlKeyOrHasMetaKey = event.ctrlKey || event.metaKey

      return run(results.at(active), hasCtrlKeyOrHasMetaKey)
    },
  }

  const onInputKeyDown = (keyboardEvent: KeyboardEvent<HTMLInputElement>) => {
    const keyboardEventKey = keyboardEvent.key
    const isPaletteKeyPress = isPaletteKey(keyboardEventKey)

    const action = isPaletteKeyPress ? keyActions[keyboardEventKey] : undefined
    if (action) {
      keyboardEvent.preventDefault()
      action(keyboardEvent)
    }
  }

  const activeCommand = results.at(active)
  const searchingNow =
    typed.length >= 2 && (debounced !== typed || found.isFetching)
  const modifierKeyValue = modifierKey()
  const optionId = (index: number) => `${listId}-${index}`
  const openPalette = () => setOpen(true)
  const showHelp = () => setHelp(true)

  const hideHelp = () => {
    setHelp(false)
    setTimeout(() => inputRef.current?.focus(), 0)
  }

  const onOpened = () => {
    ranRef.current = false
    inputRef.current?.focus()
  }

  const keepFocusAfterClose = () => ranRef.current

  return {
    messages,
    open,
    help,
    query,
    results,
    active,
    activeCommand,
    // Także w czasie opóźnienia przed zapytaniem: zamiast „brak wyników” widać „Szukam…”.
    searchingNow,
    listId,
    listRef,
    inputRef,
    modifierKey: modifierKeyValue,
    optionId,
    setQuery,
    setActive,
    onInputKeyDown,
    run,
    close,
    openPalette,
    showHelp,
    hideHelp,
    /** Wywoływane przy otwarciu: fokus w polu, licznik uruchomień od zera. */
    onOpened,
    /** Czy po zamknięciu zostawić fokus tam, gdzie ustawiło go polecenie. */
    keepFocusAfterClose,
  }
}

export type CommandPaletteViewModel = ReturnType<
  typeof useCommandPaletteViewModel
>
