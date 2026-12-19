/** Klucze TanStack Query czasu pracy. */
export const workSessionKeys = {
  all: ['work-sessions'] as const,
  day: (date: string) => ['work-sessions', 'day', date] as const,
  running: ['work-sessions', 'running'] as const,
}
