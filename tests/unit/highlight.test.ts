import { describe, expect, it } from 'vitest'
import {
  highlightCodeLine,
  markdownLines,
  InlineKind,
  CodeKind,
} from '../../src/shared/domain/highlight'

interface JoinedProps {
  lines: ReturnType<typeof markdownLines>
}

const joined = (props: JoinedProps) => {
  const { lines } = props

  return lines
    .map((markdownLine) => markdownLine.parts.map((part) => part.text).join(''))
    .join('\n')
}

describe('code highlighting', () => {
  it('Should mark keywords, strings, numbers, comments and types', () => {
    const parts = highlightCodeLine({
      line: "const retries = 3 // max\nawait send('x')".split('\n')[0]!,
      language: 'ts',
    })

    expect(parts).toEqual([
      { text: 'const', kind: CodeKind.Keyword },
      { text: ' retries = ' },
      { text: '3', kind: CodeKind.Number },
      { text: ' ' },
      { text: '// max', kind: CodeKind.Comment },
    ])
    expect(
      highlightCodeLine({ line: 'new Retry("a\\"b")', language: 'ts' }),
    ).toEqual([
      { text: 'new', kind: CodeKind.Keyword },
      { text: ' ' },
      { text: 'Retry', kind: CodeKind.Type },
      { text: '(' },
      { text: '"a\\"b"', kind: CodeKind.String },
      { text: ')' },
    ])
  })

  it('Should know hash comments and SQL keywords', () => {
    expect(
      highlightCodeLine({ line: 'x = 1  # note', language: 'py' }).at(-1),
    ).toEqual({
      text: '# note',
      kind: CodeKind.Comment,
    })
    expect(
      highlightCodeLine({ line: 'SELECT id FROM t', language: 'sql' })[0],
    ).toEqual({
      text: 'SELECT',
      kind: CodeKind.Keyword,
    })
    // Liczba w nazwie to nie liczba.
    expect(highlightCodeLine({ line: 'v2', language: 'ts' })).toEqual([
      { text: 'v2' },
    ])
  })
})

describe('markdown in the editor', () => {
  const text = [
    '## Plan',
    '- [x] **tests** for `retry`',
    '  - [ ] edge _cases_',
    '```ts',
    'const a = 1',
    '```',
    'See https://timeblame.com',
    '',
  ].join('\n')
  const lines = markdownLines({ text })

  it('Should keep every character, so the layer lines up with the text field', () => {
    expect(joined({ lines })).toBe(text)
    expect(lines).toHaveLength(8)
  })

  it('Should style headings, list markers, checked items, code blocks and links', () => {
    expect(lines[0]!.parts).toEqual([
      { text: '## ', kind: InlineKind.Marker },
      { text: 'Plan', kind: InlineKind.Heading },
    ])
    expect(lines[1]!.parts.map((part) => part.kind)).toEqual([
      'marker',
      'checkbox',
      'marker',
      'bold',
      'marker',
      'done',
      'marker',
      'code',
      'marker',
    ])
    expect(lines.slice(3, 6).map((markdownLine) => markdownLine.kind)).toEqual([
      'fence',
      'code',
      'fence',
    ])
    expect(lines[4]!.parts[0]).toEqual({
      text: 'const',
      kind: CodeKind.Keyword,
    })
    expect(lines[6]!.parts.at(-1)).toEqual({
      text: 'https://timeblame.com',
      kind: InlineKind.Link,
    })
  })

  it('Should treat an unclosed code block as code until the end', () => {
    const open = markdownLines({ text: '```\nlet x\n- not a list' })

    expect(open.map((markdownLine) => markdownLine.kind)).toEqual([
      'fence',
      'code',
      'code',
    ])
  })

  it('Should leave snake_case and plain text alone', () => {
    expect(markdownLines({ text: 'Fix snake_case_var now' })[0]!.parts).toEqual(
      [{ text: 'Fix snake_case_var now' }],
    )
  })
})
