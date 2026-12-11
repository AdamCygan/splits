/** Klucze TanStack Query tej funkcji: jedno źródło dla zapytań i unieważniania po mutacjach. */
export const entryKeys = {
  all: ['time-entries'] as const,
  day: (workDate: string) => ['time-entries', 'day', workDate] as const,
  running: ['time-entries', 'running'] as const,
  paused: ['time-entries', 'paused'] as const,
  unfinished: ['time-entries', 'unfinished'] as const,
  range: (from: string, to: string) =>
    ['time-entries', 'range', from, to] as const,
  /** Podpowiedzi zadań w formularzu wpisu. */
  search: (query: string) => ['time-entries', 'search', query] as const,
  /** Wyszukiwanie zadań w palecie poleceń (wszystkie przestrzenie i okresy). */
  searchAll: (query: string) => ['time-entries', 'search-all', query] as const,
}
