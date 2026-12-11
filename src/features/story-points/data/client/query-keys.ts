import type { QueryKey } from '@tanstack/react-query'

/** Klucze TanStack Query tej funkcji: jedno źródło dla zapytań i unieważniania po mutacjach. */
export const storyPointKeys = {
  scale: ['sp-scale'],
} as const satisfies Record<string, QueryKey>
