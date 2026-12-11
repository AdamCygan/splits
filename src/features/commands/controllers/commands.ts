import type { ComponentType } from 'react'
import {
  BarChart3,
  CalendarDays,
  CalendarOff,
  CalendarRange,
  Clock,
  Coffee,
  CreditCard,
  Download,
  Keyboard,
  Languages,
  ListTodo,
  LogOut,
  MessageSquarePlus,
  Moon,
  Pause,
  Play,
  Plus,
  Square,
  Sun,
  SunMoon,
  Timer as TimerIcon,
  Zap,
  Briefcase,
} from 'lucide-react'
import type { QuickTemplate } from '#/features/templates/data/dto'
import type { Sprint } from '#/features/sprints/data/dto'
import type { TaskType } from '#/features/task-types/data/dto'
import type { TimeEntry } from '#/features/time-entries/data/dto'
import type { WorkBreak } from '#/features/breaks/data/dto'
import { parseDateQuery } from '#/shared/domain/date-query'
import { addDays } from '#/shared/domain/dates'
import { taskGroupKey } from '#/features/reports/domain/report'
import { foldText } from '#/shared/domain/text'
import { settingsSections } from '#/features/settings/domain/sections'
import { localeNames, locales } from '#/i18n/config'
import type { Locale } from '#/i18n/config'
import { fmt } from '#/i18n/format'
import type { appMessages } from '#/i18n/messages/app'
import type { settingsMessages } from '#/i18n/messages/settings'
import { clockPrefs } from '#/lib/clock'
import type { ClockPref } from '#/lib/clock'
import { Theme } from '#/lib/theme'
import { TimerMode } from '#/features/time-entries/domain/entry-form'
import { openFeedback } from '#/features/feedback/controllers/open-feedback'
import { PLAN_NAMES } from '#/features/billing/domain/plans'
import { PlanCode } from '#/features/auth/data/dto'

interface CommandIconProps {
  'aria-hidden'?: boolean
  className?: string
}

/**
 * Model palety poleceń (M w MVVM): jakie polecenia istnieją, jak pasują do wpisanego
 * tekstu i w jakiej kolejności się pokazują. Bez Reacta: dane i akcje przychodzą
 * w `PaletteContext` z ViewModelu, więc całość da się przetestować jednostkowo.
 */

export enum Group {
  Timer = 'timer',
  Tasks = 'tasks',
  Found = 'found',
  Create = 'create',
  Actions = 'actions',
  Days = 'days',
  Pages = 'pages',
  Settings = 'settings',
  Preferences = 'preferences',
  New = 'new',
}

export const ORDER: ReadonlyArray<Group> = [
  Group.Timer,
  Group.Found,
  Group.Tasks,
  Group.Create,
  Group.Actions,
  Group.Days,
  Group.Pages,
  Group.Settings,
  Group.Preferences,
  // Wpisany tekst jako nowy wpis: na końcu, żeby nie przykrywał trafień.
  Group.New,
]

export interface Command {
  id: string
  group: Group
  label: string
  hint?: string
  /** Druga linia (np. fragment notatki). */
  detail?: string
  icon: ComponentType<CommandIconProps>
  color?: string
  /** Dodatkowe słowa do wyszukiwania (oba języki), np. „create task, nowy wpis”. */
  keywords?: string
  /** Pokazuj tylko, gdy coś wpisano (ustawienia, preferencje), żeby nie zasypać palety. */
  onlyWhenSearching?: boolean
  run: () => void
  /** Ctrl/⌘+Enter: druga akcja (dla zadań „Kontynuuj”). */
  alt?: () => void
}

/** Synonimy w obu językach, żeby „create task” i „dodaj zadanie” trafiały w to samo. */
export const KEYWORDS = {
  log: 'log time add entry new entry create task new task add task track time record time zapisz czas dodaj wpis nowy wpis utworz zadanie dodaj zadanie nowe zadanie wpisz czas todays entries dzisiejsze wpisy',
  timer:
    'start timer track now stopwatch clock in uruchom timer wlacz timer stoper licz czas start',
  pause: 'pause stop timer break wstrzymaj pauza',
  feedback:
    'report bug problem idea feedback suggestion help support contact zgłoś błąd problem pomysł sugestia pomoc kontakt',
  stop: 'stop timer finish end zatrzymaj zakoncz',
  resume: 'resume continue wznow kontynuuj',
  breakStart: 'break coffee lunch rest przerwa kawa obiad odpoczynek',
  breakEnd: 'end break back to work koniec przerwy wracam',
  template: 'template quick log szablon szybki',
  day: 'day summary yesterday history forgot past dzien podsumowanie wczoraj historia zapomnialem',
  report: 'report analytics stats chart sprint raport statystyki wykres',
  tasks: 'tasks list sprint board zadania lista',
  export: 'export csv download invoice timesheet eksport pobierz faktura',
  dayOff:
    'day off vacation holiday sick leave pto dzien wolny urlop swieto l4 choroba',
  upgrade: 'upgrade pro plan billing pay subscription platnosc subskrypcja kup',
  logout: 'logout log out sign out wyloguj',
  theme: 'theme dark light mode appearance motyw ciemny jasny wyglad',
  clock: 'time format clock 12 24 hour am pm format godziny zegar',
  language: 'language english polish polski angielski jezyk',
  shortcuts: 'keyboard shortcuts hotkeys keys help skroty klawiszowe pomoc',
  workspace:
    'workspace switch job client company employer przestrzen przelacz praca klient firma pracodawca',
}

type AppText = (typeof appMessages)['en']
type SettingsText = (typeof settingsMessages)['en']

export interface PaletteActions {
  go: (to: string, search?: Record<string, string>) => void
  pause: (entry: TimeEntry) => void
  stop: (entry: TimeEntry) => void
  resume: (entry: TimeEntry) => void
  startBreak: () => void
  endBreak: (id: string) => void
  setTheme: (theme: Theme) => void
  setClock: (preference: ClockPref) => void
  setLocale: (locale: Locale) => void
  signOut: () => void
  showShortcuts: () => void
  switchWorkspace: (id: string) => void
  newWorkspace: () => void
}

/** Wszystko, czego model potrzebuje z aplikacji: dane, teksty, formatowanie i akcje. */
export interface PaletteContext {
  text: AppText
  settingsText: SettingsText
  /** Podpis polecenia „Zgłoś problem albo pomysł”. */
  feedbackLabel: string
  /** Przestrzenie: przełączanie i nowa przestrzeń z palety. */
  workspaces: PaletteWorkspaces
  locale: Locale
  today: string
  isPro: boolean
  running: TimeEntry | null
  paused: ReadonlyArray<TimeEntry>
  runningBreak: WorkBreak | null
  templates: ReadonlyArray<QuickTemplate>
  currentSprint: Sprint | undefined
  typeOf: (id: string) => TaskType | undefined
  formatMinutes: (minutes: number) => string
  formatDay: (date: string) => string
  actions: PaletteActions
}

export interface PaletteWorkspace {
  id: string
  name: string
  /** Alt+Shift+cyfra albo null (dziesiąta i dalsze). */
  shortcut: string | null
}

export interface PaletteWorkspaces {
  items: ReadonlyArray<PaletteWorkspace>
  currentId: string | null
  switchLabel: string
  createLabel: string
}

export interface QueryWordsProps {
  typed: string
}

/** Słowa zapytania bez wielkości liter i polskich znaków. */
export const queryWords = (props: QueryWordsProps) => {
  const { typed } = props

  return foldText({ text: typed }).split(/\s+/).filter(Boolean)
}

export interface MatchesWordsProps {
  command: Command
  words: ReadonlyArray<string>
}

/** Czy polecenie pasuje do zapytania: każde słowo w nazwie, podpowiedzi albo synonimach. */
export function matchesWords(props: MatchesWordsProps) {
  const { command, words } = props

  const hasNoWords = words.length === 0
  if (hasNoWords) {
    return !command.onlyWhenSearching
  }

  const hay = foldText({
    text: `${command.label} ${command.hint ?? ''} ${command.keywords ?? ''}`,
  })

  return words.every((word) => hay.includes(word))
}

export interface OrderResultsProps {
  list: ReadonlyArray<Command>
  limit?: number
}

/** Wyniki w stałej kolejności grup (ORDER), najwyżej `limit`. */
export const orderResults = (props: OrderResultsProps) => {
  const { list, limit = 60 } = props

  return ORDER.flatMap((group) =>
    list.filter((command) => command.group === group),
  ).slice(0, limit)
}

export interface BuildCommandsProps {
  context: PaletteContext
}

export interface GoProps {
  to: string
  search?: Record<string, string>
}

/** Stałe polecenia palety: teraz trwa, nowy wpis, akcje, dni, strony, ustawienia, preferencje. */
export function buildCommands(props: BuildCommandsProps): Array<Command> {
  const { context } = props

  const { text, actions } = context
  const commands = text.commands

  const go = (props: GoProps) => {
    const { to, search } = props

    return () => actions.go(to, search)
  }

  const list: Array<Command> = []

  // Teraz trwa: timer, przerwa i wstrzymane zadania na samej górze.
  const { running, runningBreak } = context
  if (running) {
    list.push(
      {
        id: 'timer-pause',
        group: Group.Timer,
        label: fmt({
          template: commands.pause,
          variables: { title: running.title },
        }),
        icon: Pause,
        keywords: KEYWORDS.pause,
        run: () => actions.pause(running),
      },
      {
        id: 'timer-stop',
        group: Group.Timer,
        label: fmt({
          template: commands.stop,
          variables: { title: running.title },
        }),
        icon: Square,
        keywords: KEYWORDS.stop,
        run: () => actions.stop(running),
      },
    )
  }

  if (runningBreak) {
    list.push({
      id: 'break-end',
      group: Group.Timer,
      label: commands.breakEnd,
      icon: Coffee,
      keywords: KEYWORDS.breakEnd,
      run: () => actions.endBreak(runningBreak.id),
    })
  }

  for (const timeEntry of context.paused) {
    list.push({
      id: `resume-${timeEntry.id}`,
      group: Group.Timer,
      label: fmt({
        template: commands.resume,
        variables: { title: timeEntry.title },
      }),
      icon: Play,
      keywords: KEYWORDS.resume,
      run: () => actions.resume(timeEntry),
    })
  }

  // Nowy wpis: zawsze pod ręką.
  list.push(
    {
      id: 'log',
      group: Group.Create,
      label: commands.logTime,
      hint: commands.logTimeHint,
      icon: Plus,
      keywords: KEYWORDS.log,
      run: go({ to: '/app', search: { log: '' } }),
    },
    {
      id: 'timer',
      group: Group.Create,
      label: commands.timer,
      icon: TimerIcon,
      keywords: KEYWORDS.timer,
      run: go({ to: '/app', search: { mode: TimerMode.Timer } }),
    },
  )

  if (!runningBreak) {
    list.push({
      id: 'break',
      group: Group.Actions,
      label: commands.breakStart,
      icon: Coffee,
      keywords: KEYWORDS.breakStart,
      run: actions.startBreak,
    })
  }

  for (const template of context.templates) {
    const type = context.typeOf(template.taskTypeId)

    const defaultDurationMinutes = template.defaultDurationMinutes
    const hasDefaultDurationMinutes = defaultDurationMinutes !== null

    const defaultDurationMinutesLine = hasDefaultDurationMinutes
      ? context.formatMinutes(defaultDurationMinutes)
      : commands.templateHint
    const hotkeyItem = template.hotkey ? `Alt+${template.hotkey}` : null

    list.push({
      id: `tpl-${template.id}`,
      group: Group.Actions,
      label: fmt({
        template: commands.template,
        variables: { name: template.title },
      }),
      hint: [defaultDurationMinutesLine, hotkeyItem]
        .filter(Boolean)
        .join(' · '),
      icon: Zap,
      color: type?.color,
      keywords: `${KEYWORDS.template} ${type?.name ?? ''}`,
      run: go({ to: '/app', search: { template: template.id } }),
    })
  }

  // Dni: wczoraj (po wpisaniu); wpisana data daje swój dzień w `typedCommands`.
  const yesterday = addDays({ value: context.today, days: -1 })

  list.push(
    {
      id: 'yesterday-log',
      group: Group.Days,
      label: commands.yesterdayLog,
      icon: CalendarDays,
      keywords: KEYWORDS.day,
      onlyWhenSearching: true,
      run: go({ to: '/app', search: { date: yesterday } }),
    },
    {
      id: 'yesterday-open',
      group: Group.Days,
      label: commands.yesterdayOpen,
      icon: CalendarDays,
      keywords: KEYWORDS.day,
      onlyWhenSearching: true,
      run: go({ to: '/app/day', search: { date: yesterday } }),
    },
  )

  // Strony.
  const pages: Array<Omit<Command, 'group'>> = [
    {
      id: 'p-today',
      label: text.nav.today,
      icon: Clock,
      keywords: 'today home dzis',
      run: go({ to: '/app' }),
    },
    {
      id: 'p-tasks',
      label: text.nav.tasks,
      icon: ListTodo,
      keywords: KEYWORDS.tasks,
      run: go({ to: '/app/tasks' }),
    },
    {
      id: 'p-sprints',
      label: text.nav.sprints,
      icon: CalendarRange,
      keywords: 'sprints sprinty',
      run: go({ to: '/app/sprints' }),
    },
    {
      id: 'p-reports',
      label: text.nav.reports,
      icon: BarChart3,
      keywords: KEYWORDS.report,
      run: go({ to: '/app/analytics' }),
    },
  ]
  const sprint = context.currentSprint
  if (sprint) {
    pages.push(
      {
        id: 'sprint-report',
        label: commands.sprintReport,
        hint: sprint.name,
        icon: BarChart3,
        keywords: KEYWORDS.report,
        onlyWhenSearching: true,
        run: go({ to: '/app/analytics', search: { sprint: sprint.id } }),
      },
      {
        id: 'sprint-tasks',
        label: commands.sprintTasks,
        hint: sprint.name,
        icon: ListTodo,
        keywords: KEYWORDS.tasks,
        onlyWhenSearching: true,
        run: go({ to: '/app/tasks', search: { sprint: sprint.id } }),
      },
    )
  }

  const proHint = context.isPro ? undefined : PLAN_NAMES[PlanCode.Pro]

  pages.push({
    id: 'export',
    label: commands.export,
    hint: proHint,
    icon: Download,
    keywords: KEYWORDS.export,
    onlyWhenSearching: true,
    run: go({ to: '/app/analytics' }),
  })
  list.push(...pages.map((page) => ({ ...page, group: Group.Pages })))

  // Ustawienia.
  for (const { to, key, icon } of settingsSections) {
    list.push({
      id: `s-${to}`,
      group: Group.Settings,
      label: context.settingsText.sections[key].title,
      hint: context.settingsText.sections[key].text,
      icon,
      keywords: `settings ustawienia ${key}`,
      onlyWhenSearching: true,
      run: go({ to }),
    })
  }

  list.push({
    id: 'day-off',
    group: Group.Settings,
    label: commands.dayOff,
    icon: CalendarOff,
    keywords: KEYWORDS.dayOff,
    onlyWhenSearching: true,
    run: go({ to: '/app/settings/days-off' }),
  })

  // Przestrzenie: przełączenie na inną i nowa przestrzeń.
  for (const paletteWorkspace of context.workspaces.items) {
    const isCurrentWorkspace =
      paletteWorkspace.id === context.workspaces.currentId
    if (isCurrentWorkspace) {
      continue
    }

    list.push({
      id: `ws-${paletteWorkspace.id}`,
      group: Group.Actions,
      label: fmt({
        template: context.workspaces.switchLabel,
        variables: {
          name: paletteWorkspace.name,
        },
      }),
      hint: paletteWorkspace.shortcut ?? undefined,
      icon: Briefcase,
      keywords: KEYWORDS.workspace,
      onlyWhenSearching: true,
      run: () => actions.switchWorkspace(paletteWorkspace.id),
    })
  }

  list.push({
    id: 'ws-new',
    group: Group.Actions,
    label: context.workspaces.createLabel,
    icon: Briefcase,
    keywords: KEYWORDS.workspace,
    onlyWhenSearching: true,
    run: actions.newWorkspace,
  })
  list.push({
    id: 'feedback',
    group: Group.Actions,
    label: context.feedbackLabel,
    icon: MessageSquarePlus,
    keywords: KEYWORDS.feedback,
    onlyWhenSearching: true,
    run: () => openFeedback(),
  })

  if (!context.isPro) {
    list.push({
      id: 'upgrade',
      group: Group.Settings,
      label: commands.upgrade,
      icon: CreditCard,
      keywords: KEYWORDS.upgrade,
      onlyWhenSearching: true,
      run: go({ to: '/app/settings/plan' }),
    })
  }

  // Preferencje.
  const themeIcons = {
    [Theme.Dark]: Moon,
    [Theme.Light]: Sun,
    [Theme.System]: SunMoon,
  }

  for (const tableHeader of [Theme.Dark, Theme.Light, Theme.System]) {
    list.push({
      id: `theme-${tableHeader}`,
      group: Group.Preferences,
      label: `${text.menu.theme}: ${text.menu.themes[tableHeader]}`,
      icon: themeIcons[tableHeader],
      keywords: KEYWORDS.theme,
      onlyWhenSearching: true,
      run: () => actions.setTheme(tableHeader),
    })
  }

  for (const preference of clockPrefs) {
    list.push({
      id: `clock-${preference}`,
      group: Group.Preferences,
      label: fmt({
        template: commands.clock,
        variables: { name: text.menu.clocks[preference] },
      }),
      icon: Clock,
      keywords: KEYWORDS.clock,
      onlyWhenSearching: true,
      run: () => actions.setClock(preference),
    })
  }

  for (const locale of locales.filter(
    (otherLocale) => otherLocale !== context.locale,
  )) {
    list.push({
      id: `lang-${locale}`,
      group: Group.Preferences,
      label: fmt({
        template: commands.language,
        variables: { name: localeNames[locale] },
      }),
      icon: Languages,
      keywords: KEYWORDS.language,
      onlyWhenSearching: true,
      run: () => actions.setLocale(locale),
    })
  }

  list.push(
    {
      id: 'shortcuts',
      group: Group.Preferences,
      label: commands.shortcuts,
      icon: Keyboard,
      keywords: KEYWORDS.shortcuts,
      onlyWhenSearching: true,
      run: actions.showShortcuts,
    },
    {
      id: 'logout',
      group: Group.Preferences,
      label: commands.logout,
      icon: LogOut,
      keywords: KEYWORDS.logout,
      onlyWhenSearching: true,
      run: actions.signOut,
    },
  )

  return list
}

export interface TaskCommandMeta {
  minutes?: number
  finished?: boolean
  running?: boolean
  snippet?: string | null
}

export interface TaskCommandProps {
  context: PaletteContext
  entry: TimeEntry
  group: Extract<Group, Group.Tasks | Group.Found>
  meta?: TaskCommandMeta
}

/** Zadanie jako polecenie: Enter otwiera stronę zadania, Ctrl+Enter kontynuuje pracę. */
export function taskCommand(props: TaskCommandProps): Command {
  const { context, entry, group, meta = {} } = props

  const commands = context.text.commands

  const id = `t-${taskGroupKey({ entry })}`
  const runningItem = meta.running
    ? commands.running
    : meta.finished
      ? commands.finished
      : null
  const metaMinutes = meta.minutes
  const hasMinutes = metaMinutes !== undefined

  const minutesLine = hasMinutes
    ? fmt({
        template: commands.taskMeta,
        variables: {
          date: context.formatDay(entry.workDate),
          time: context.formatMinutes(metaMinutes),
        },
      })
    : context.formatDay(entry.workDate)

  const hint = [runningItem, minutesLine].filter(Boolean).join(' · ')
  const detail = meta.snippet ?? undefined
  const color = context.typeOf(entry.taskTypeId)?.color

  const run = () => {
    const optionalLink: Record<string, string> = entry.link
      ? { link: entry.link }
      : {}

    return context.actions.go('/app/task', {
      type: entry.taskTypeId,
      title: entry.title,
      ...optionalLink,
    })
  }

  const alt = () => context.actions.resume(entry)

  return {
    id,
    group,
    label: entry.title,
    hint,
    detail,
    icon: ListTodo,
    color,
    run,
    alt,
  }
}

export interface TypedCommandsProps {
  context: PaletteContext
  typed: string
}

export interface GoParams {
  to: string
  search?: Record<string, string>
}

/** Polecenia z wpisanego tekstu: nowy wpis lub timer z tym tytułem i dzień, gdy to data. */
export function typedCommands(props: TypedCommandsProps): Array<Command> {
  const { context, typed } = props

  if (!typed) {
    return []
  }

  const commands = context.text.commands

  const go = (props: GoParams) => {
    const { to, search } = props

    return () => context.actions.go(to, search)
  }

  const list: Array<Command> = [
    {
      id: 'log-titled',
      group: Group.New,
      label: fmt({ template: commands.logTitled, variables: { title: typed } }),
      icon: Plus,
      run: go({ to: '/app', search: { log: typed } }),
    },
    {
      id: 'timer-titled',
      group: Group.New,
      label: fmt({
        template: commands.timerTitled,
        variables: { title: typed },
      }),
      icon: TimerIcon,
      run: go({ to: '/app', search: { log: typed, mode: TimerMode.Timer } }),
    },
  ]
  const date = parseDateQuery({ raw: typed, today: context.today })
  if (date) {
    const isToday = date === context.today

    const daySearch: Record<string, string> = isToday ? {} : { date }

    list.push(
      {
        id: 'date-log',
        group: Group.Days,
        label: fmt({
          template: commands.dayLog,
          variables: { date: context.formatDay(date) },
        }),
        icon: CalendarDays,
        run: go({ to: '/app', search: daySearch }),
      },
      {
        id: 'date-open',
        group: Group.Days,
        label: fmt({
          template: commands.dayOpen,
          variables: { date: context.formatDay(date) },
        }),
        icon: CalendarDays,
        run: go({ to: '/app/day', search: { date } }),
      },
    )
  }

  return list
}
