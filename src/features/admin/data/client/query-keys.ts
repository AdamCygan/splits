import type {
  AdminUserFilter,
  AdminActionFilter,
} from '#/features/admin/data/dto'

/** Klucze TanStack Query tej funkcji: jedno źródło dla zapytań i unieważniania po mutacjach. */
export const adminKeys = {
  all: ['admin'] as const,
  stats: ['admin', 'stats'] as const,
  users: (filter: AdminUserFilter) => ['admin', 'users', filter] as const,
  user: (id: string) => ['admin', 'user', id] as const,
  invoices: (id: string) => ['admin', 'invoices', id] as const,
  actions: (filter: AdminActionFilter) => ['admin', 'actions', filter] as const,
}
