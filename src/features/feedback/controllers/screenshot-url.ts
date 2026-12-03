import { environment } from '#/lib/env'
import { base } from '#/shared/data/http'

/**
 * Adres obrazu zrzutu: autor zgłoszenia albo (w panelu admina) administrator. Obraz idzie
 * z ciasteczkiem sesji jak każde żądanie API, więc obcy dostaje 404.
 */
export const screenshotUrl = (
  feedbackId: string,
  screenshotId: string,
  asAdmin = false,
) =>
  `${environment.VITE_API_URL}${base}${asAdmin ? '/admin' : ''}/feedback/${feedbackId}/screenshots/${screenshotId}`
