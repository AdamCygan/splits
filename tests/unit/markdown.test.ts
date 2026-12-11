import { describe, expect, it } from 'vitest'
import {
  continueList,
  indentList,
  insertCodeBlock,
  notePlainText,
  toggleLinePrefix,
  toggleTaskAt,
  toggleWrap,
} from '../../src/shared/domain/markdown'
import type { TextState } from '../../src/shared/domain/markdown'

interface StateProps {
  marked: string
}

/** `|` oznacza kursor, `«` i `»` zaznaczenie. */
function state(props: StateProps): TextState {
  const { marked } = props

  const caret = marked.indexOf('|')
  const hasCaret = caret !== -1
  if (hasCaret) {
    const value = marked.replace('|', '')

    return { value, start: caret, end: caret }
  }

  const start = marked.indexOf('«')
  const end = marked.indexOf('»') - 1

  const valueValue = marked.replace('«', '').replace('»', '')

  return { value: valueValue, start, end }
}

interface ShowProps {
  textState: TextState | null
}

function show(props: ShowProps): string | null {
  const { textState } = props

  if (!textState) {
    return null
  }

  const isCollapsed = textState.start === textState.end
  if (isCollapsed) {
    return (
      textState.value.slice(0, textState.start) +
      '|' +
      textState.value.slice(textState.start)
    )
  }

  return `${textState.value.slice(0, textState.start)}«${textState.value.slice(textState.start, textState.end)}»${textState.value.slice(textState.end)}`
}

describe('note editor operations', () => {
  it('Should wrap and unwrap a selection', () => {
    expect(
      show({
        textState: toggleWrap({
          textState: state({ marked: 'Fix «retry» logic' }),
          marker: '**',
          placeholder: 'bold',
        }),
      }),
    ).toBe('Fix **«retry»** logic')
    expect(
      show({
        textState: toggleWrap({
          textState: state({ marked: 'Fix **«retry»** logic' }),
          marker: '**',
          placeholder: 'bold',
        }),
      }),
    ).toBe('Fix «retry» logic')
    expect(
      show({
        textState: toggleWrap({
          textState: state({ marked: 'Fix «**retry**» logic' }),
          marker: '**',
          placeholder: 'bold',
        }),
      }),
    ).toBe('Fix «retry» logic')
  })

  it('Should insert a selected placeholder without a selection', () => {
    expect(
      show({
        textState: toggleWrap({
          textState: state({ marked: 'Run |' }),
          marker: '`',
          placeholder: 'code',
        }),
      }),
    ).toBe('Run `«code»`')
  })

  it('Should toggle list and heading prefixes on every selected line', () => {
    expect(
      show({
        textState: toggleLinePrefix({
          textState: state({ marked: '«one\ntwo»' }),
          prefix: '- [ ] ',
        }),
      }),
    ).toBe('«- [ ] one\n- [ ] two»')
    expect(
      show({
        textState: toggleLinePrefix({
          textState: state({ marked: '«- [ ] one\n- [ ] two»' }),
          prefix: '- [ ] ',
        }),
      }),
    ).toBe('«one\ntwo»')
    expect(
      show({
        textState: toggleLinePrefix({
          textState: state({ marked: '«- one\n- two»' }),
          prefix: '1. ',
        }),
      }),
    ).toBe('«1. one\n2. two»')
    expect(
      show({
        textState: toggleLinePrefix({
          textState: state({ marked: 'Sum|mary' }),
          prefix: '## ',
        }),
      }),
    ).toBe('## Sum|mary')
    expect(
      show({
        textState: toggleLinePrefix({
          textState: state({ marked: 'Plan\n|' }),
          prefix: '- [ ] ',
        }),
      }),
    ).toBe('Plan\n- [ ] |')
    expect(
      show({
        textState: toggleLinePrefix({
          textState: state({ marked: '## Sum|mary' }),
          prefix: '## ',
        }),
      }),
    ).toBe('Sum|mary')
  })

  it('Should wrap lines in a code block or open an empty one', () => {
    expect(
      insertCodeBlock({ textState: state({ marked: '«const a = 1»' }) }).value,
    ).toBe('```\nconst a = 1\n```')
    expect(
      show({
        textState: insertCodeBlock({ textState: state({ marked: 'Logs:|' }) }),
      }),
    ).toBe('Logs:\n```\n|\n```')
  })

  it('Should continue a list on Enter and end it on an empty item', () => {
    expect(
      show({
        textState: continueList({
          textState: state({ marked: '- [x] done|' }),
        }),
      }),
    ).toBe('- [x] done\n- [ ] |')
    expect(
      show({
        textState: continueList({ textState: state({ marked: '1. one|' }) }),
      }),
    ).toBe('1. one\n2. |')
    expect(
      show({
        textState: continueList({
          textState: state({ marked: '  - nested|' }),
        }),
      }),
    ).toBe('  - nested\n  - |')
    expect(
      show({
        textState: continueList({ textState: state({ marked: '- one\n- |' }) }),
      }),
    ).toBe('- one\n\n|')
    expect(continueList({ textState: state({ marked: 'plain|' }) })).toBeNull()
    expect(
      continueList({ textState: state({ marked: '```\n- not a list|' }) }),
    ).toBeNull()
  })

  it('Should nest a list item on Tab and bring it back on Shift+Tab', () => {
    expect(
      show({
        textState: indentList({
          textState: state({ marked: '- one\n- tw|o' }),
          direction: 1,
        }),
      }),
    ).toBe('- one\n  - tw|o')
    expect(
      show({
        textState: indentList({
          textState: state({ marked: '1. one\n2. tw|o' }),
          direction: 1,
        }),
      }),
    ).toBe('1. one\n   2. tw|o')
    expect(
      show({
        textState: indentList({
          textState: state({ marked: '- [ ] one\n- [ ] tw|o' }),
          direction: 1,
        }),
      }),
    ).toBe('- [ ] one\n  - [ ] tw|o')
    // Trzeci poziom pod drugim.
    expect(
      show({
        textState: indentList({
          textState: state({ marked: '- a\n  - b\n  - |c' }),
          direction: 1,
        }),
      }),
    ).toBe('- a\n  - b\n    - |c')
    // Pierwsza pozycja nie ma pod czym się schować.
    expect(
      show({
        textState: indentList({
          textState: state({ marked: '- on|e' }),
          direction: 1,
        }),
      }),
    ).toBe('- on|e')
    expect(
      show({
        textState: indentList({
          textState: state({ marked: '- a\n  - |b' }),
          direction: -1,
        }),
      }),
    ).toBe('- a\n- |b')
    expect(
      show({
        textState: indentList({
          textState: state({ marked: '1. a\n   - |b' }),
          direction: -1,
        }),
      }),
    ).toBe('1. a\n- |b')
    // Poza listą Tab działa normalnie (fokus idzie dalej).
    expect(
      indentList({ textState: state({ marked: 'plain |text' }), direction: 1 }),
    ).toBeNull()
  })

  it('Should indent every selected list line', () => {
    expect(
      show({
        textState: indentList({
          textState: state({ marked: '- a\n«- b\n- c»' }),
          direction: 1,
        }),
      }),
    ).toBe('- a\n«  - b\n  - c»')
  })

  it('Should move an empty nested item one level up on Enter', () => {
    expect(
      show({
        textState: continueList({ textState: state({ marked: '- a\n  - |' }) }),
      }),
    ).toBe('- a\n- |')
  })

  it('Should tick the checkbox of the list item at an offset', () => {
    const text = 'Todo:\n- [ ] tests\n- [x] review'

    expect(toggleTaskAt({ text, offset: text.indexOf('- [ ]') })).toBe(
      'Todo:\n- [x] tests\n- [x] review',
    )
    expect(toggleTaskAt({ text, offset: text.indexOf('- [x]') })).toBe(
      'Todo:\n- [ ] tests\n- [ ] review',
    )
    expect(toggleTaskAt({ text, offset: 0 })).toBeNull()
  })

  it('Should turn a note into plain text for short previews', () => {
    expect(
      notePlainText({
        text: '## Done\n- [x] **tests** for `retry`\n- see [PR](https://x.y)\n```\ncode\n```',
      }),
    ).toBe('Done\ntests for retry\n• see PR\ncode')
    // Zwykły tekst zostaje bez zmian.
    expect(
      notePlainText({ text: 'Fixed snake_case_var. Waiting for QA.' }),
    ).toBe('Fixed snake_case_var. Waiting for QA.')
  })
})
