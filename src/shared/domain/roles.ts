/**
 * Role konta jako flagi bitowe: konto może mieć kilka ról naraz, a w bazie jest jedna
 * liczba, czyli ich suma (Client | Admin = 5). Baza pilnuje zakresu i tego, że każde konto
 * jest klientem (CHECK users_roles_valid), a serwer przyjmuje tylko liczby, nigdy nazw ról.
 */
export enum Role {
  Client = 1,
  Manager = 2,
  Admin = 4,
}

/** Wszystkie znane role naraz: górna granica poprawnej sumy. */
export const ALL_ROLES = Role.Client | Role.Manager | Role.Admin

/** Nazwy ról do dziennika zmian i eksportu CSV. */
export const roleNames: Record<Role, string> = {
  [Role.Client]: 'client',
  [Role.Manager]: 'manager',
  [Role.Admin]: 'admin',
}

const everyRole = [Role.Client, Role.Manager, Role.Admin]

export interface HasRoleProps {
  roles: number
  role: Role
}

/** Czy suma ról zawiera daną rolę. */
export function hasRole({ roles, role }: HasRoleProps) {
  return (roles & role) === role
}

export interface ChangeRoleProps {
  roles: number
  role: Role
  enabled: boolean
}

/** Suma ról z dodaną albo zdjętą rolą (klienta nie da się zdjąć). */
export function withRole({ roles, role, enabled }: ChangeRoleProps) {
  const isClientRemoval = role === Role.Client && !enabled
  if (isClientRemoval) {
    return roles
  }

  const nextRoles = enabled ? roles | role : roles & ~role

  return nextRoles
}

export interface RolesProps {
  roles: number
}

/** Poprawna suma ról: liczba całkowita z samych znanych bitów, zawsze z rolą klienta. */
export function isValidRoles({ roles }: RolesProps) {
  const isKnownMask =
    Number.isInteger(roles) &&
    roles >= Role.Client &&
    roles <= ALL_ROLES &&
    hasRole({ roles, role: Role.Client })

  return isKnownMask
}

/** Nazwy ról z sumy, np. 5 → "client+admin". */
export function rolesLabel({ roles }: RolesProps) {
  return everyRole
    .filter((role) => hasRole({ roles, role }))
    .map((role) => roleNames[role])
    .join('+')
}

/** Skrót do najczęstszego sprawdzenia: konto administratora. */
export function isAdmin({ roles }: RolesProps) {
  return hasRole({ roles, role: Role.Admin })
}
