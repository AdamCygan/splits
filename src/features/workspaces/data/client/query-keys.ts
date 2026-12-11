/** Klucze TanStack Query tej funkcji: jedno źródło dla zapytań i unieważniania po mutacjach. */
export const workspaceKeys = {
  state: ['workspaces'] as const,
  /** Timer z innej przestrzeni (z /bootstrap; odświeżany razem z nim). */
  elsewhere: ['running-elsewhere'] as const,
}
