import type { QueryKey } from '@tanstack/react-query'

/** Klucze TanStack Query tej funkcji: jedno źródło dla zapytań i unieważniania po mutacjach. */
export const sprintKeys = {
  cadence: ['sprint-cadence'],
  all: ['sprints'],
} as const satisfies Record<string, QueryKey>
