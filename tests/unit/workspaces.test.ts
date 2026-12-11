import { describe, expect, it } from 'vitest'
import {
  copyNeeds,
  resolveApply,
  shouldAskToday,
  uniqueName,
  workspaceForDigit,
  workspaceShortcut,
} from '#/features/workspaces/domain/workspaces'
import {
  CopyKind,
  ApplyKind,
} from '../../src/features/workspaces/domain/workspaces'
import { ApplyPreference } from '../../src/shared/domain/apply'

describe('shouldAskToday', () => {
  const base = {
    workspaceCount: 2,
    askDaily: true,
    pickedOn: '2026-11-27',
    today: '2026-11-28',
  }

  it('Should ask on the first visit of the day when there are several workspaces', () => {
    expect(shouldAskToday({ input: base })).toBe(true)
    expect(shouldAskToday({ input: { ...base, pickedOn: null } })).toBe(true)
  })

  it('Should not ask again the same day, with one workspace or when turned off', () => {
    expect(shouldAskToday({ input: { ...base, pickedOn: '2026-11-28' } })).toBe(
      false,
    )
    expect(shouldAskToday({ input: { ...base, workspaceCount: 1 } })).toBe(
      false,
    )
    expect(shouldAskToday({ input: { ...base, askDaily: false } })).toBe(false)
  })
})

describe('resolveApply', () => {
  it('Should change only the current workspace when there is just one', () => {
    expect(
      resolveApply({
        prefs: { [ApplyKind.Tags]: ApplyPreference.All },
        kind: ApplyKind.Tags,
        workspaceCount: 1,
      }),
    ).toBe(ApplyPreference.This)
  })

  it('Should follow the saved choice and return null when it has to ask', () => {
    expect(
      resolveApply({
        prefs: { [ApplyKind.Tags]: ApplyPreference.All },
        kind: ApplyKind.Tags,
        workspaceCount: 2,
      }),
    ).toBe(ApplyPreference.All)
    expect(
      resolveApply({
        prefs: { [ApplyKind.Tags]: ApplyPreference.This },
        kind: ApplyKind.Tags,
        workspaceCount: 3,
      }),
    ).toBe(ApplyPreference.This)
    expect(
      resolveApply({ prefs: {}, kind: ApplyKind.Tags, workspaceCount: 2 }),
    ).toBeNull()
    expect(
      resolveApply({
        prefs: { [ApplyKind.Tags]: ApplyPreference.Ask },
        kind: ApplyKind.Tags,
        workspaceCount: 2,
      }),
    ).toBeNull()
  })
})

describe('workspace shortcuts', () => {
  it('Should give Alt+Shift+1…9 to the first nine workspaces only', () => {
    expect(workspaceShortcut({ index: 0 })).toBe('Alt+Shift+1')
    expect(workspaceShortcut({ index: 8 })).toBe('Alt+Shift+9')
    expect(workspaceShortcut({ index: 9 })).toBeNull()
    expect(workspaceShortcut({ index: -1 })).toBeNull()
  })

  it('Should find the workspace for a digit', () => {
    const list = ['a', 'b']

    expect(workspaceForDigit({ list, digit: 2 })).toBe('b')
    expect(workspaceForDigit({ list, digit: 3 })).toBeNull()
    expect(workspaceForDigit({ list, digit: 0 })).toBeNull()
  })
})

describe('copying between workspaces', () => {
  it('Should bring work types along with templates', () => {
    expect(copyNeeds({ kinds: [CopyKind.Templates] })).toEqual([
      'templates',
      'workTypes',
    ])
    expect(
      copyNeeds({ kinds: [CopyKind.Templates, CopyKind.WorkTypes] }),
    ).toEqual(['templates', 'workTypes'])
    expect(copyNeeds({ kinds: [CopyKind.Tags] })).toEqual(['tags'])
  })

  it('Should name a copy uniquely within the 40-character limit', () => {
    expect(uniqueName({ name: 'Acme', taken: ['Other'] })).toBe('Acme')
    expect(uniqueName({ name: 'Acme', taken: ['acme'] })).toBe('Acme (2)')
    expect(uniqueName({ name: 'Acme', taken: ['Acme', 'Acme (2)'] })).toBe(
      'Acme (3)',
    )
    const long = 'x'.repeat(40)
    const copy = uniqueName({ name: long, taken: [long] })

    expect(copy).toHaveLength(40)
    expect(copy.endsWith(' (2)')).toBe(true)
  })
})
