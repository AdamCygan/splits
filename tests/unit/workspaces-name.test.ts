import { describe, expect, it } from 'vitest'
import { workspaceDisplayName } from '../../src/features/workspaces/domain/workspaces'

describe('workspace display name', () => {
  it('Should show the default workspace name in the interface language', () => {
    expect(
      workspaceDisplayName({ name: 'Moja przestrzeń', locale: 'en' }),
    ).toBe('My workspace')
    expect(workspaceDisplayName({ name: 'My workspace', locale: 'pl' })).toBe(
      'Moja przestrzeń',
    )
  })

  it('Should keep a name the user typed', () => {
    expect(workspaceDisplayName({ name: 'Client ACME', locale: 'pl' })).toBe(
      'Client ACME',
    )
  })
})
