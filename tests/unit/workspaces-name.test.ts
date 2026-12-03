import { describe, expect, it } from 'vitest'
import { workspaceDisplayName } from '../../src/features/workspaces/domain/workspaces'

describe('workspace display name', () => {
  it('Should show the default workspace name in the interface language', () => {
    expect(workspaceDisplayName('Moja przestrzeń', 'en')).toBe('My workspace')
    expect(workspaceDisplayName('My workspace', 'pl')).toBe('Moja przestrzeń')
  })

  it('Should keep a name the user typed', () => {
    expect(workspaceDisplayName('Client ACME', 'pl')).toBe('Client ACME')
  })
})
