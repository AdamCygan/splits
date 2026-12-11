import type {
  TaskSearchResult,
  TimeEntry,
  RankedSearchResult,
} from '#/features/time-entries/data/dto'
import { aggregateTasks, isLaterSession } from './task-groups'
import type { TaskAggregate } from './task-groups'

interface ScoredResult {
  result: RankedSearchResult
  score: number
}

export const TASK_SEARCH_LIMIT = 8

export interface LikePatternProps {
  query: string
}

/** Wzorzec ILIKE z tekstu użytkownika: % i _ są zwykłymi znakami. */
export const likePattern = (props: LikePatternProps) => {
  const { query } = props

  return `%${query.trim().replace(/[\\%_]/g, (character) => `\\${character}`)}%`
}

export interface GroupSearchResultsProps {
  entries: ReadonlyArray<TimeEntry>
}

/**
 * Wyniki wyszukiwania zadań: sesje zgrupowane jak w raportach (link albo typ + tytuł),
 * najświeższa sesja, łączny czas, czy zakończone i czy właśnie trwa. Najnowsze najpierw.
 */
export function groupSearchResults(
  props: GroupSearchResultsProps,
): Array<TaskSearchResult> {
  const { entries } = props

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
export function searchWords(props: SearchWordsProps) {
  const { query } = props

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
const plain = (props: PlainProps) => {
  const { note } = props

  return note
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/^\s*(?:[-*+]\s+\[[ xX]\]|[-*+]|\d+\.|#{1,6}|>)\s*/gm, '')
    .replace(/[*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

export interface NoteSnippetProps {
  note: string
  words: ReadonlyArray<string>
}

/** Fragment notatki wokół pierwszego trafionego słowa, np. „…retry policy for 5xx…”. */
export function noteSnippet(props: NoteSnippetProps) {
  const { note, words } = props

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

  const hasStart = start > 0

  const leadingEllipsis = hasStart ? '…' : ''
  const isCutAtEnd = end < text.length

  const trailingEllipsis = isCutAtEnd ? '…' : ''

  return `${leadingEllipsis}${text.slice(start, end).trim()}${trailingEllipsis}`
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
export function rankSearchResults(
  props: RankSearchResultsProps,
): Array<RankedSearchResult> {
  const { entries, query, limit = 12 } = props

  const words = searchWords({ query })
  const hasNoWords = words.length === 0
  if (hasNoWords) {
    return []
  }

  const notesOf = (timeEntry: TimeEntry) =>
    [timeEntry.note, timeEntry.overtimeNote, timeEntry.extensionNote]
      .filter(Boolean)
      .join('\n')
  const scored: Array<ScoredResult> = []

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
    const inHead = words.every((word) => {
      const isWordInTitleOrWordInLink =
        title.includes(word) || link.includes(word)

      return isWordInTitleOrWordInLink
    })
    // Fragment z najświeższej sesji, której notatka zawiera któreś słowo.
    const withNote = [...task.sessions]
      .sort((left, right) => {
        const isLeftLater = isLaterSession({ entry: left, otherEntry: right })

        const order = isLeftLater ? -1 : 1

        return order
      })
      .map(notesOf)
      .find((text) =>
        words.some((word) => text.toLocaleLowerCase().includes(word)),
      )

    const score = inTitle ? 3 : inHead ? 2 : 1
    const noInHeadAndHasWithNote = !inHead && withNote

    const snippet = noInHeadAndHasWithNote
      ? noteSnippet({ note: withNote, words })
      : null

    scored.push({
      score,
      result: {
        ...toSearchResult(task),
        snippet,
      },
    })
  }

  return scored
    .sort((left, right) => right.score - left.score)
    .slice(0, limit)
    .map((scoredResult) => scoredResult.result)
}
