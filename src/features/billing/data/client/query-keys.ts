/** Klucze TanStack Query tej funkcji: jedno źródło dla zapytań i unieważniania po mutacjach. */
export const billingKeys = {
  status: ['billing', 'status'] as const,
  invoices: ['invoices'] as const,
  /** Sprawdzenie sesji Stripe Checkout po powrocie z płatności. */
  sync: (sessionId: string) => ['billing', 'sync', sessionId] as const,
}
