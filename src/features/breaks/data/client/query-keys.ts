/** Klucze TanStack Query przerw: lista z dnia i trwająca przerwa. */
export const breakKeys = {
  all: ['breaks'] as const,
  day: (date: string) => ['breaks', 'day', date] as const,
  running: ['breaks', 'running'] as const,
}
