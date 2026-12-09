import { describe, expect, it } from 'vitest'
import {
  Role,
  hasRole,
  isAdmin,
  isValidRoles,
  rolesLabel,
  withRole,
} from '../../src/shared/domain/roles'

const clientAndAdmin = withRole({
  roles: Role.Client,
  role: Role.Admin,
  enabled: true,
})

describe('roles as bit flags', () => {
  it('Should keep several roles in one number', () => {
    expect(clientAndAdmin).toBe(5)
    expect(hasRole({ roles: clientAndAdmin, role: Role.Client })).toBe(true)
    expect(hasRole({ roles: clientAndAdmin, role: Role.Manager })).toBe(false)
    expect(isAdmin({ roles: clientAndAdmin })).toBe(true)
    expect(rolesLabel({ roles: 7 })).toBe('client+manager+admin')
  })

  it('Should remove a role but never the client role', () => {
    const removed = withRole({
      roles: clientAndAdmin,
      role: Role.Admin,
      enabled: false,
    })

    expect(removed).toBe(Role.Client)
    expect(
      withRole({ roles: Role.Client, role: Role.Client, enabled: false }),
    ).toBe(Role.Client)
  })

  it.each([
    [1, true],
    [5, true],
    [7, true],
    [0, false],
    [2, false],
    [8, false],
    [1.5, false],
    [-1, false],
  ])('Should treat %s as valid: %s', (roles, valid) => {
    expect(isValidRoles({ roles })).toBe(valid)
  })
})
