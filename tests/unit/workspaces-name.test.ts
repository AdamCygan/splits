import { describe, expect, it } from 'vitest'
import { workspaceDisplayName } from '../../src/features/workspaces/domain/workspaces'
import { Locale } from '../../src/i18n/config'

describe('workspace display name', () => {
  it('Should show the default workspace name in the interface language', () => {
    expect(
      workspaceDisplayName({ name: 'Moja przestrzeń', locale: Locale.En }),
    ).toBe('My workspace')
    expect(
      workspaceDisplayName({ name: 'My workspace', locale: Locale.Pl }),
    ).toBe('Moja przestrzeń')
  })

  it('Should keep a name the user typed', () => {
    expect(
      workspaceDisplayName({ name: 'Client ACME', locale: Locale.Pl }),
    ).toBe('Client ACME')
  })
})
