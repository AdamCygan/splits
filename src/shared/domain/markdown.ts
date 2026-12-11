interface ListMarker {
  indent: number
  marker: string
}

/**
 * Notatki to Markdown (GFM). Stare notatki to zwykły tekst i tak zostają w bazie:
 * renderer zachowuje pojedyncze nowe linie, a konstrukcje, które łatwo złapać przypadkiem
 * (wcięcie 4 spacjami jako kod, podkreślenie `---` jako nagłówek), są wyłączone.
 *
 * Tu są czyste operacje edytora: zaznaczenie wchodzi, nowy tekst i zaznaczenie wychodzą.
 */

export interface TextState {
  value: string
  start: number
  end: number
}

interface LineRangeProps {
  value: string
  start: number
  end: number
}

/** Początek i koniec linii obejmujących zaznaczenie. */
function lineRange(props: LineRangeProps) {
  const { value, start, end } = props

  const from = value.lastIndexOf('\n', start - 1) + 1
  // Zaznaczenie kończące się tuż po nowej linii nie obejmuje kolejnej linii.
  const endsWithNewline = end > start && value[end - 1] === '\n'

  const last = endsWithNewline ? end - 1 : end
  const newline = value.indexOf('\n', last)

  const isLastLine = newline === -1

  const to = isLastLine ? value.length : newline

  return { from, to }
}

export interface ToggleWrapProps {
  textState: TextState
  marker: string
  placeholder: string
}

/**
 * Otacza zaznaczenie znacznikami (`**`, `_`, `` ` ``); bez zaznaczenia wstawia `placeholder`
 * i go zaznacza. Gdy zaznaczenie już jest otoczone tymi znacznikami, zdejmuje je.
 */
export function toggleWrap(props: ToggleWrapProps): TextState {
  const { textState, marker, placeholder } = props

  const { value, start, end } = textState
  const markerLength = marker.length
  const before = value.slice(start - markerLength, start)
  const after = value.slice(end, end + markerLength)
  const isWrapped = before === marker && after === marker
  if (isWrapped) {
    const valueValue =
      value.slice(0, start - markerLength) +
      value.slice(start, end) +
      value.slice(end + markerLength)
    const startValue = start - markerLength
    const endValue = end - markerLength

    return {
      value: valueValue,
      start: startValue,
      end: endValue,
    }
  }

  const selected = value.slice(start, end)
  const isSelectionWrapped =
    selected.length >= 2 * markerLength &&
    selected.startsWith(marker) &&
    selected.endsWith(marker)
  if (isSelectionWrapped) {
    const inner = selected.slice(markerLength, -markerLength)

    const valueValue = value.slice(0, start) + inner + value.slice(end)
    const endValue = start + inner.length

    return {
      value: valueValue,
      start,
      end: endValue,
    }
  }

  const inner = selected || placeholder

  const valueValue =
    value.slice(0, start) + marker + inner + marker + value.slice(end)
  const startValue = start + markerLength
  const endValue = start + markerLength + inner.length

  return {
    value: valueValue,
    start: startValue,
    end: endValue,
  }
}

const LIST_PREFIX = /^(\s*)(?:[-*+] \[[ xX]\] |[-*+] |\d+[.)] |#{1,6} )/

export interface ToggleLinePrefixProps {
  textState: TextState
  prefix: string
}

/**
 * Przełącza prefiks linii (`## `, `- `, `- [ ] `, `1. `) dla wszystkich zaznaczonych linii.
 * Gdy wszystkie już go mają, zdejmuje; inny prefiks listy/nagłówka zamienia na nowy.
 */
export function toggleLinePrefix(props: ToggleLinePrefixProps): TextState {
  const { textState, prefix } = props

  const { from, to } = lineRange({
    value: textState.value,
    start: textState.start,
    end: textState.end,
  })
  const lines = textState.value.slice(from, to).split('\n')
  const numbered = prefix === '1. '

  const has = (line: string) => {
    const match = LIST_PREFIX.exec(line)
    if (!match) {
      return false
    }

    const marker = match[0].slice(match[1]!.length)

    const matchesMarker = numbered
      ? /^\d+[.)] $/.test(marker)
      : marker === prefix

    return matchesMarker
  }

  const filled = lines.filter((line) => line.trim() !== '')
  // Pusta linia (kursor na nowej linii) dostaje prefiks, nie jest „już sformatowana”.
  const allHave = filled.length > 0 && filled.every(has)
  let count = 0
  const next = lines.map((line) => {
    const isEmptyItem = line.trim() === '' && lines.length > 1
    if (isEmptyItem) {
      return line
    }

    const match = LIST_PREFIX.exec(line)
    const indent = match?.[1] ?? /^\s*/.exec(line)![0]
    const start = match ? match[0].length : indent.length

    const body = line.slice(start)
    if (allHave) {
      return indent + body
    }

    count += 1

    const listMarker = numbered ? `${count}. ` : prefix

    return indent + listMarker + body
  })
  const replaced = next.join('\n')
  const value =
    textState.value.slice(0, from) + replaced + textState.value.slice(to)
  const isCaretOnSingleLine =
    textState.start === textState.end && lines.length === 1
  if (isCaretOnSingleLine) {
    // Kursor zostaje w tym samym miejscu tekstu linii.
    const shift = replaced.length - (to - from)
    const position = Math.max(from, textState.start + shift)

    return { value, start: position, end: position }
  }

  const end = from + replaced.length

  return { value, start: from, end }
}

export interface InsertCodeBlockProps {
  textState: TextState
  language?: string
}

/** Blok kodu wokół zaznaczonych linii (albo pusty blok z kursorem w środku). */
export function insertCodeBlock(props: InsertCodeBlockProps): TextState {
  const { textState, language = '' } = props

  const { value, start, end } = textState
  const isCollapsed = start === end
  if (isCollapsed) {
    const atLineStart = start === 0 || value[start - 1] === '\n'
    const lead = atLineStart ? '' : '\n'
    const fence = `${lead}\`\`\`${language}\n`
    const isAtLineEnd = value[start] === '\n' || start === value.length

    const tail = isAtLineEnd ? '\n```' : '\n```\n'

    const valueValue = value.slice(0, start) + fence + tail + value.slice(start)
    const startValue = start + fence.length
    const endValue = start + fence.length

    return {
      value: valueValue,
      start: startValue,
      end: endValue,
    }
  }

  const { from, to } = lineRange({ value, start, end })
  const body = value.slice(from, to)
  const block = `\`\`\`${language}\n${body}\n\`\`\``

  const valueValue = value.slice(0, from) + block + value.slice(to)
  const startValue = from + 4 + language.length
  const endValue = from + 4 + language.length + body.length

  return {
    value: valueValue,
    start: startValue,
    end: endValue,
  }
}

const CONTINUE = /^(\s*)([-*+] \[[ xX]\] |[-*+] |(\d+)([.)]) )/

export interface ContinueListProps {
  textState: TextState
}

/**
 * Enter w liście: nowa pozycja z tym samym znacznikiem (numer +1, pusty checkbox).
 * Enter w pustej pozycji kończy listę. `null` = zwykły Enter.
 */
export function continueList(props: ContinueListProps): TextState | null {
  const { textState } = props

  const { value, start, end } = textState
  const hasSelection = start !== end
  if (hasSelection) {
    return null
  }

  const from = value.lastIndexOf('\n', start - 1) + 1
  const line = value.slice(from, start)
  const match = CONTINUE.exec(line)
  if (!match) {
    return null
  }

  // Wewnątrz bloku kodu Enter zostaje zwykłym Enterem.
  const fences = value.slice(0, from).match(/^```/gm)?.length ?? 0
  const isInsideFence = fences % 2 === 1
  if (isInsideFence) {
    return null
  }

  const [whole, indent, marker, number, delim] = match
  const isAtLineEnd =
    line.length === whole.length &&
    value.slice(start).split('\n')[0]!.trim() === ''
  if (isAtLineEnd) {
    // Pusta pozycja zagnieżdżona: wraca poziom wyżej (jak w edytorach tekstu).
    const isIndented = indent!.length > 0
    if (isIndented) {
      return indentList({ textState, direction: -1 })
    }

    // Pusta pozycja: koniec listy. Zostaje pusta linia, żeby dalszy tekst nie dokleił się
    // do ostatniej pozycji (w Markdown linia tuż pod listą jest jej częścią).
    const hasFromAndNotIs = from > 0 && value[from - 2] !== '\n'

    const blank = hasFromAndNotIs ? '\n' : ''

    const valueValue = value.slice(0, from) + blank + value.slice(start)
    const startValue = from + blank.length
    const endValue = from + blank.length

    return {
      value: valueValue,
      start: startValue,
      end: endValue,
    }
  }

  const hasNumber = number !== undefined

  const nextMarker = hasNumber
    ? `${Number(number) + 1}${delim} `
    : marker!.replace(/\[[xX]\]/, '[ ]')
  const insert = `\n${indent}${nextMarker}`

  const valueValue = value.slice(0, start) + insert + value.slice(end)
  const startValue = start + insert.length
  const endValue = start + insert.length

  return {
    value: valueValue,
    start: startValue,
    end: endValue,
  }
}

const LIST_ITEM = /^( *)([-*+]|\d+[.)]) /

interface MarkerWidthProps {
  marker: string
}

/** Szerokość znacznika z odstępem: zagnieżdżona pozycja zaczyna się pod tekstem rodzica. */
const markerWidth = (props: MarkerWidthProps) => {
  const { marker } = props

  return marker.length + 1
}

export interface IndentListProps {
  textState: TextState
  direction: 1 | -1
}

export interface PreviousProps {
  upTo: Array<string>
}

/**
 * Tab / Shift+Tab w liście: pozycja schodzi poziom niżej (pod poprzednią pozycję) albo
 * wraca poziom wyżej. Wcięcie liczy się od znacznika rodzica (`- ` = 2, `1. ` = 3 spacje),
 * tak jak wymaga Markdown. `null` = w zaznaczeniu nie ma pozycji listy (Tab przenosi fokus).
 */
export function indentList(props: IndentListProps): TextState | null {
  const { textState, direction } = props

  const { value } = textState
  const { from, to } = lineRange({
    value,
    start: textState.start,
    end: textState.end,
  })
  const before = value.slice(0, from).split('\n')

  before.pop() // pusty fragment po ostatnim \n (albo cały tekst przed pierwszą linią)
  const lines = value.slice(from, to).split('\n')
  const hasNoListItems = !lines.some((line) => LIST_ITEM.test(line))
  if (hasNoListItems) {
    return null
  }

  // Poprzednie pozycje listy (z już zmienionymi liniami zaznaczenia), najbliższe najpierw.
  const previous = (props: PreviousProps) => {
    const { upTo } = props

    const items: Array<ListMarker> = []

    for (let index = upTo.length - 1; index >= 0; index--) {
      const line = upTo[index]!
      const match = LIST_ITEM.exec(line)
      const isPlainLine = line.trim() !== '' && !/^\s/.test(line)
      if (match) {
        items.push({ indent: match[1]!.length, marker: match[2]! })
      } else if (isPlainLine) {
        break
      }
    }

    return items
  }

  const done: Array<string> = []
  let caretShift = 0

  for (const [key, line] of lines.entries()) {
    const match = LIST_ITEM.exec(line)
    if (!match) {
      done.push(line)
      continue
    }

    const indent = match[1]!.length
    const items = previous({ upTo: [...before, ...done] })
    let next = indent
    const isIndenting = direction === 1
    const isNested = indent > 0
    if (isIndenting) {
      // Schodzi pod poprzednią pozycję z tego samego poziomu; pierwsza pozycja zostaje.
      const sibling = items.find((item) => item.indent <= indent)
      const isSibling = sibling && sibling.indent === indent
      if (isSibling) {
        next = indent + markerWidth({ marker: sibling.marker })
      }
    } else if (isNested) {
      next = items.find((item) => item.indent < indent)?.indent ?? 0
    }

    const isFirstLine = key === 0
    if (isFirstLine) {
      caretShift = next - indent
    }

    done.push(' '.repeat(next) + line.slice(indent))
  }

  const replaced = done.join('\n')
  const result = value.slice(0, from) + replaced + value.slice(to)
  const isCaretOnSingleLine =
    textState.start === textState.end && lines.length === 1
  if (isCaretOnSingleLine) {
    const position = Math.max(from, textState.start + caretShift)

    return { value: result, start: position, end: position }
  }

  const end = from + replaced.length

  return { value: result, start: from, end }
}

export interface ToggleTaskAtProps {
  text: string
  offset: number
}

/**
 * Przełącza checkbox pozycji listy zaczynającej się na `offset` (pozycja z parsera Markdown).
 * Zwraca `null`, gdy w tym miejscu nie ma checkboxa.
 */
export function toggleTaskAt(props: ToggleTaskAtProps): string | null {
  const { text, offset } = props

  const match = /^[ \t>]*(?:[-*+]|\d+[.)])[ \t]+\[( |x|X)\]/.exec(
    text.slice(offset),
  )
  if (!match) {
    return null
  }

  const at = offset + match[0].length - 2
  const isMatch = match[1] === ' '

  const next = isMatch ? 'x' : ' '

  return text.slice(0, at) + next + text.slice(at + 1)
}

export interface NotePlainTextProps {
  text: string
}

/** Notatka jako zwykły tekst (krótkie podglądy, czytniki ekranu w skrótach). */
export function notePlainText(props: NotePlainTextProps): string {
  const { text } = props

  return text
    .replace(/^```[^\n]*\n?/gm, '')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^(\s*)[-*+]\s+\[[ xX]\]\s+/gm, '$1')
    .replace(/^(\s*)[-*+]\s+/gm, '$1• ')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/(^|[^\w*])[*_](?!\s)(.+?)(?<!\s)[*_](?![\w*])/g, '$1$2')
    .replace(/`([^`]+)`/g, '$1')
    .replace(
      /!?\[([^\]]*)\]\(([^)]*)\)/g,
      (_unused, label: string, url: string) => label || url,
    )
    .trim()
}
