/**
 * Przestrzenie: osobne zestawy projektów, sprintów, ustawień i wpisów pod jednym kontem
 * (np. dwóch pracodawców). Reguły wspólne dla serwera, API i interfejsu.
 */

import { Locale } from '#/i18n/config'
import { ApplyPreference } from '#/shared/domain/apply'
import type { ApplyTo } from '#/shared/domain/apply'

/** Ciasteczko z bieżącą przestrzenią tej przeglądarki (każde urządzenie pamięta własną). */
export const WORKSPACE_COOKIE = 'app_ws'

export const WORKSPACE_NAME_MAX = 40

/**
 * Rzeczy, które można zmienić od razu we wszystkich przestrzeniach albo skopiować do innej.
 * Projekty, szablony i wpisy zawsze należą do jednej przestrzeni.
 */
export enum ApplyKind {
  DaysOff = 'daysOff',
  Sprints = 'sprints',
  WorkTypes = 'workTypes',
  Statuses = 'statuses',
  Tags = 'tags',
  StoryPoints = 'storyPoints',
  Workday = 'workday',
}

export const APPLY_KINDS = Object.values(ApplyKind)

export type ApplyTarget = ApplyTo
export type ApplyPreferences = Partial<Record<ApplyKind, ApplyPreference>>

export const isApplyKind = (value: unknown): value is ApplyKind =>
  (APPLY_KINDS as ReadonlyArray<unknown>).includes(value)

const APPLY_TARGETS: ReadonlyArray<unknown> = [
  ApplyPreference.This,
  ApplyPreference.All,
]

export const isApplyTarget = (value: unknown): value is ApplyTarget =>
  APPLY_TARGETS.includes(value)

export interface ApplyPreferenceProps {
  prefs: ApplyPreferences
  kind: ApplyKind
}

/** Zapisany wybór dla rodzaju zmian; brak = pytaj. */
export const applyPreference = (
  props: ApplyPreferenceProps,
): ApplyPreference => {
  const { prefs, kind } = props

  return prefs[kind] ?? ApplyPreference.Ask
}

export interface ResolveApplyProps {
  prefs: ApplyPreferences
  kind: ApplyKind
  workspaceCount: number
}

/**
 * Gdzie trafi zmiana bez pytania. Jedna przestrzeń = zawsze tylko ta; 'ask' zwraca null,
 * czyli trzeba zapytać.
 */
export function resolveApply(props: ResolveApplyProps): ApplyTarget | null {
  const { prefs, kind, workspaceCount } = props

  const isSingleWorkspace = workspaceCount <= 1
  if (isSingleWorkspace) {
    return ApplyPreference.This
  }

  const preference = applyPreference({ prefs, kind })

  const isAskPreference = preference === ApplyPreference.Ask

  const apply = isAskPreference ? null : preference

  return apply
}

/** Co można skopiować z innej przestrzeni (przy tworzeniu albo później z ustawień). */
export enum CopyKind {
  WorkTypes = 'workTypes',
  Statuses = 'statuses',
  StoryPoints = 'storyPoints',
  Tags = 'tags',
  Templates = 'templates',
  Workday = 'workday',
  Sprints = 'sprints',
  DaysOff = 'daysOff',
}

export const COPY_KINDS = Object.values(CopyKind)

/** Domyślny zestaw kopiowany do nowej przestrzeni: konfiguracja, bez kalendarza. */
export const DEFAULT_COPY: ReadonlyArray<CopyKind> = [
  CopyKind.WorkTypes,
  CopyKind.Statuses,
  CopyKind.StoryPoints,
  CopyKind.Tags,
  CopyKind.Templates,
  CopyKind.Workday,
]

export const isCopyKind = (value: unknown): value is CopyKind =>
  (COPY_KINDS as ReadonlyArray<unknown>).includes(value)

export interface CopyNeedsProps {
  kinds: ReadonlyArray<CopyKind>
}

/** Szablony wskazują rodzaje pracy, więc bez nich kopiują się tylko te, które pasują nazwą. */
export const copyNeeds = (props: CopyNeedsProps) => {
  const { kinds } = props

  const needsWorkTypes =
    kinds.includes(CopyKind.Templates) && !kinds.includes(CopyKind.WorkTypes)

  const kindsWithDependencies = needsWorkTypes
    ? [...kinds, CopyKind.WorkTypes]
    : [...kinds]

  return kindsWithDependencies
}

export interface DefaultWorkspaceNameProps {
  locale: Locale
}

export const defaultWorkspaceName = (props: DefaultWorkspaceNameProps) => {
  const { locale } = props

  const isPl = locale === Locale.Pl

  const localizedName = isPl ? 'Moja przestrzeń' : 'My workspace'

  return localizedName
}

const DEFAULT_NAMES = new Set([
  defaultWorkspaceName({ locale: Locale.En }),
  defaultWorkspaceName({ locale: Locale.Pl }),
])

export interface WorkspaceDisplayNameProps {
  name: string
  locale: Locale
}

/**
 * Nazwa przestrzeni do pokazania: domyślna nazwa nadana przy zakładaniu konta idzie za językiem
 * interfejsu (konto założone po polsku, a otwarte po angielsku, pokaże „My workspace”).
 * Nazwy wpisane przez użytkownika zostają bez zmian.
 */
export const workspaceDisplayName = (props: WorkspaceDisplayNameProps) => {
  const { name, locale } = props

  const isNameInDEFAULTNAMES = DEFAULT_NAMES.has(name)

  const displayName = isNameInDEFAULTNAMES
    ? defaultWorkspaceName({ locale })
    : name

  return displayName
}

export interface WorkspaceRef {
  id: string
  name: string
}

export interface WorkspaceShortcutProps {
  index: number
}

/** Skrót klawiszowy przestrzeni na liście (pierwsze dziewięć): Alt+Shift+1…9. */
export const workspaceShortcut = (props: WorkspaceShortcutProps) => {
  const { index } = props

  const hasShortcut = index >= 0 && index < 9

  const shortcut = hasShortcut ? `Alt+Shift+${index + 1}` : null

  return shortcut
}

export interface WorkspaceForDigitProps<T> {
  list: ReadonlyArray<T>
  digit: number
}

/** Przestrzeń dla skrótu Alt+Shift+cyfra (cyfra 1–9). */
export const workspaceForDigit = <T>(props: WorkspaceForDigitProps<T>) => {
  const { list, digit } = props

  const isWorkspaceDigit = digit >= 1 && digit <= 9

  const workspace = isWorkspaceDigit ? (list[digit - 1] ?? null) : null

  return workspace
}

/** Pierwsze wejście danego dnia z kilkoma przestrzeniami: zapytać, w czym dziś pracujesz. */
export interface AskTodayInput {
  workspaceCount: number
  askDaily: boolean
  /** Dzień ostatniego wyboru na tym urządzeniu (YYYY-MM-DD) albo null. */
  pickedOn: string | null
  today: string
}

export interface ShouldAskTodayProps {
  input: AskTodayInput
}

export function shouldAskToday(props: ShouldAskTodayProps) {
  const { input } = props

  return (
    input.workspaceCount > 1 && input.askDaily && input.pickedOn !== input.today
  )
}

export interface UniqueNameProps {
  name: string
  taken: ReadonlyArray<string>
}

/** Unikalna nazwa kopii: „Acme (2)”, „Acme (3)”… */
export function uniqueName(props: UniqueNameProps) {
  const { name, taken } = props

  const used = new Set(
    taken.map((existingName) => existingName.trim().toLowerCase()),
  )
  const base = name.trim().slice(0, WORKSPACE_NAME_MAX)
  const isBaseFree = !used.has(base.toLowerCase())
  if (isBaseFree) {
    return base
  }

  for (let index = 2; ; index++) {
    const suffix = ` (${index})`
    const candidate = base.slice(0, WORKSPACE_NAME_MAX - suffix.length) + suffix
    const isCandidateFree = !used.has(candidate.toLowerCase())
    if (isCandidateFree) {
      return candidate
    }
  }
}
