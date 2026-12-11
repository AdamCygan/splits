import type { AdminFeedbackFilter } from '../dto'

/** Klucze TanStack Query tej funkcji: jedno źródło dla zapytań i unieważniania po mutacjach. */
export const feedbackKeys = {
  all: ['feedback'] as const,
  mine: ['feedback', 'mine'] as const,
  admin: (filter: AdminFeedbackFilter) =>
    ['feedback', 'admin', filter] as const,
  /** Liczniki otwartych zgłoszeń (plakietka w menu admina). */
  adminOpen: ['feedback', 'admin', 'open'] as const,
}
