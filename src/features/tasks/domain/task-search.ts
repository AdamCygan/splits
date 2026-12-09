import type {
  TaskSearchResult,
  TimeEntry,
} from '#/features/time-entries/data/dto'
import { aggregateTasks, isLaterSession } from './task-groups'
import type { TaskAggregate } from './task-groups'

export const TASK_SEARCH_LIMIT = 8

export interface LikePatternProps {
  query: string
}

/** Wzorzec ILIKE z tekstu użytkownika: % i _ są zwykłymi znakami. */
export const likePattern = ({ query }: LikePatternProps) =>
  `%${query.trim().replace(/[\\%_]/g, (character) => `\\${character}`)}%`

export interface GroupSearchResultsProps {
  entries: ReadonlyArray<TimeEntry>
}

/**
 * Wyniki wyszukiwania zadań: sesje zgrupowane jak w raportach (link albo typ + tytuł),
 * najświeższa sesja, łączny czas, czy zakończone i czy właśnie trwa. Najnowsze najpierw.
 */
export function groupSearchResults({
  entries,
}: GroupSearchResultsProps): Array<TaskSearchResult> {
  return aggregateTasks({ entries })
    .slice(0, TASK_SEARCH_LIMIT)
    .map(toSearchResult)
}

const toSearchResult = (task: TaskAggregate): TaskSearchResult => ({
  entry: task.latest,
  workedMinutes: task.workedMinutes,
  sessions: task.sessions.length,
  lastDate: task.lastDate,
  finished: task.finished,
  running: task.running,
})

export interface SearchWordsProps {
  query: string
}

/** Słowa zapytania (bez duplikatów, najwyżej 6), małymi literami. */
export function searchWords({ query }: SearchWordsProps) {
  return [
    ...new Set(
      query
        .toLocaleLowerCase()
        .split(/\s+/)
        .map((part) => part.trim())
        .filter((part) => part.length > 0),
    ),
  ].slice(0, 6)
}

interface PlainProps {
  note: string
}

/** Notatka jako zwykły tekst: bez znaczników Markdown, w jednej linii. */
const plain = ({ note }: PlainProps) =>
  note
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/^\s*(?:[-*+]\s+\[[ xX]\]|[-*+]|\d+\.|#{1,6}|>)\s*/gm, '')
    .replace(/[*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim()

export interface NoteSnippetProps {
  note: string
  words: ReadonlyArray<string>
}

/** Fragment notatki wokół pierwszego trafionego słowa, np. „…retry policy for 5xx…”. */
export function noteSnippet({ note, words }: NoteSnippetProps) {
  const text = plain({ note })
  const lower = text.toLocaleLowerCase()
  const at = words
    .map((word) => lower.indexOf(word))
    .filter((word) => word >= 0)
    .sort((left, right) => left - right)[0]
  const isUnknownTask = at === undefined
  if (isUnknownTask) {
    return null
  }

  const start = Math.max(0, at - 40)
  const end = Math.min(text.length, at + 80)

  return `${start > 0 ? '…' : ''}${text.slice(start, end).trim()}${end < text.length ? '…' : ''}`
}

export type RankedSearchResult = TaskSearchResult & {
  /** Fragment notatki, gdy zadanie znalazło się dzięki notatce. */
  snippet: string | null
}

export interface RankSearchResultsProps {
  entries: ReadonlyArray<TimeEntry>
  query: string
  limit?: number
}

/**
 * Wyszukiwarka palety (Ctrl+K): każde słowo musi wystąpić w tytule, linku albo notatce
 * którejś sesji zadania. Najwyżej: wszystkie słowa w tytule, potem w tytule lub linku,
 * potem w notatkach; w ramach grupy najświeższe najpierw.
 */
export function rankSearchResults({
  entries,
  query,
  limit = 12,
}: RankSearchResultsProps): Array<RankedSearchResult> {
  const words = searchWords({ query })
  const hasNoWords = words.length === 0
  if (hasNoWords) {
    return []
  }

  const notesOf = (timeEntry: TimeEntry) =>
    [timeEntry.note, timeEntry.overtimeNote, timeEntry.extensionNote]
      .filter(Boolean)
      .join('\n')
  const scored: Array<{ result: RankedSearchResult; score: number }> = []

  // aggregateTasks zwraca zadania od ostatnio ruszanego; sort niżej jest stabilny,
  // więc w obrębie tej samej punktacji ta kolejność zostaje.
  for (const task of aggregateTasks({ entries })) {
    const title = task.latest.title.toLocaleLowerCase()
    const link = (task.latest.link ?? '').toLocaleLowerCase()
    const notes = task.sessions.map(notesOf).join('\n').toLocaleLowerCase()
    const haystack = `${title}\n${link}\n${notes}`
    const missesAnyWord = !words.every((word) => haystack.includes(word))
    if (missesAnyWord) {
      continue
    }

    const inTitle = words.every((word) => title.includes(word))
    const inHead = words.every(
      (word) => title.includes(word) || link.includes(word),
    )
    // Fragment z najświeższej sesji, której notatka zawiera któreś słowo.
    const withNote = [...task.sessions]
      .sort((left, right) =>
        isLaterSession({ entry: left, otherEntry: right }) ? -1 : 1,
      )
      .map(notesOf)
      .find((text) =>
        words.some((word) => text.toLocaleLowerCase().includes(word)),
      )

    scored.push({
      score: inTitle ? 3 : inHead ? 2 : 1,
      result: {
        ...toSearchResult(task),
        snippet:
          !inHead && withNote ? noteSnippet({ note: withNote, words }) : null,
      },
    })
  }

  return scored
    .sort((left, right) => right.score - left.score)
    .slice(0, limit)
    .map((scoredResult) => scoredResult.result)
}
