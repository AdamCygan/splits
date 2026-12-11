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

/** Najmniejsza poprawna suma ról: sam klient. */
const LOWEST_ROLES: number = Role.Client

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
export function hasRole(props: HasRoleProps) {
  const { roles, role } = props

  const flag: number = role

  return (roles & flag) === flag
}

export interface ChangeRoleProps {
  roles: number
  role: Role
  enabled: boolean
}

/** Suma ról z dodaną albo zdjętą rolą (klienta nie da się zdjąć). */
export function withRole(props: ChangeRoleProps) {
  const { roles, role, enabled } = props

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
export function isValidRoles(props: RolesProps) {
  const { roles } = props

  const isKnownMask =
    Number.isInteger(roles) &&
    roles >= LOWEST_ROLES &&
    roles <= ALL_ROLES &&
    hasRole({ roles, role: Role.Client })

  return isKnownMask
}

/** Nazwy ról z sumy, np. 5 → "client+admin". */
export function rolesLabel(props: RolesProps) {
  const { roles } = props

  return everyRole
    .filter((role) => hasRole({ roles, role }))
    .map((role) => roleNames[role])
    .join('+')
}

/** Skrót do najczęstszego sprawdzenia: konto administratora. */
export function isAdmin(props: RolesProps) {
  const { roles } = props

  return hasRole({ roles, role: Role.Admin })
}
