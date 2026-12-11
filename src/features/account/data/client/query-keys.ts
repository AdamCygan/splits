import type { QueryKey } from '@tanstack/react-query'

/** Klucze TanStack Query tej funkcji: jedno źródło dla zapytań i unieważniania po mutacjach. */
export const accountKeys = {
  me: ['me'],
  security: ['security'],
  sessions: ['sessions'],
} as const satisfies Record<string, QueryKey>
