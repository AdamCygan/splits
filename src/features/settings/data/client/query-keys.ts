import type { QueryKey } from '@tanstack/react-query'

/** Klucze TanStack Query tej funkcji: jedno źródło dla zapytań i unieważniania po mutacjach. */
export const settingsKeys = {
  all: ['settings'],
} as const satisfies Record<string, QueryKey>
