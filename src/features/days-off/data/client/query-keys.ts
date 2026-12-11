/** Klucze TanStack Query dni wolnych. */
export const dayOffKeys = {
  all: ['days-off'] as const,
  range: (from: string, to: string) => ['days-off', from, to] as const,
}
