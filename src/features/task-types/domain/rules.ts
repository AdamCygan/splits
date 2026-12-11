/**
 * Reguły walidacji wspólne dla formularzy, warstwy demo i (lustrzanie) API/bazy.
 * Zmiana tutaj = zmiana CHECK-ów w docs/database/schema.sql i walidatorów w .NET.
 */
export const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/
export const PROJECT_KEY_RE = /^[A-Z][A-Z0-9]{1,9}$/
export const USERNAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{2,29}$/
export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/

export const LIMITS = {
  taskTypeName: 40,
  linkLabel: 40,
  statusName: 30,
  sprintName: 80,
  sprintGoal: 500,
  sprintLengthDays: { min: 1, max: 56 },
  projectName: 80,
  tagName: 30,
  templateLabel: 40,
  templateTitle: 200,
  templateDuration: { min: 1, max: 720 },
  displayName: 80,
  passwordMin: 10,
  passwordMax: 128,
  workdayMinutes: { min: 0, max: 1440 },
} as const

export const ROUNDING_OPTIONS = [0, 1, 5, 10, 15, 30] as const

/** Nazwa koloru z palety (etykieta dla czytników ekranu w słowniku). */
export enum PaletteName {
  Indigo = 'indigo',
  Blue = 'blue',
  Teal = 'teal',
  Green = 'green',
  Amber = 'amber',
  Orange = 'orange',
  Pink = 'pink',
  Violet = 'violet',
  Slate = 'slate',
  Ink = 'ink',
}

/** Kolor palety: wartość CSS i nazwa. */
export interface PaletteSwatch {
  value: string
  name: PaletteName
}

/** Paleta kolorów do wyboru w panelu — nazwy dla czytników ekranu w słowniku. */
export const PALETTE: readonly [PaletteSwatch, ...Array<PaletteSwatch>] = [
  { value: '#3D3BF3', name: PaletteName.Indigo },
  { value: '#2C8FD6', name: PaletteName.Blue },
  { value: '#0F9F86', name: PaletteName.Teal },
  { value: '#4C9A2A', name: PaletteName.Green },
  { value: '#E8A33D', name: PaletteName.Amber },
  { value: '#E5603B', name: PaletteName.Orange },
  { value: '#DB4A7C', name: PaletteName.Pink },
  { value: '#8B5CF6', name: PaletteName.Violet },
  { value: '#8A8FA8', name: PaletteName.Slate },
  { value: '#14162B', name: PaletteName.Ink },
]

export interface SameNameProps {
  name: string
  otherName: string
}

export const sameName = (props: SameNameProps) => {
  const { name, otherName } = props

  return (
    name.trim().toLocaleLowerCase() === otherName.trim().toLocaleLowerCase()
  )
}

export interface ExtractTaskKeyProps {
  url: string
}

/** Klucz zadania z linku: PAY-142 (Jira) albo !481 (GitLab MR) albo #123 (GitHub). */
export function extractTaskKey(props: ExtractTaskKeyProps): string | null {
  const { url } = props

  const jira = url.match(/\b([A-Z][A-Z0-9]{1,9}-\d+)\b/)
  if (jira) {
    return jira[1]!
  }

  const mergeRequest = url.match(/merge_requests\/(\d+)/)
  if (mergeRequest) {
    return `!${mergeRequest[1]}`
  }

  const github = url.match(/\/(?:pull|issues)\/(\d+)/)
  if (github) {
    return `#${github[1]}`
  }

  return null
}
