import { environment } from '#/lib/env'
import { base } from '#/shared/data/http'

export interface ScreenshotUrlProps {
  feedbackId: string
  screenshotId: string
  asAdmin?: boolean
}

/**
 * Adres obrazu zrzutu: autor zgłoszenia albo (w panelu admina) administrator. Obraz idzie
 * z ciasteczkiem sesji jak każde żądanie API, więc obcy dostaje 404.
 */
export const screenshotUrl = (props: ScreenshotUrlProps) => {
  const { feedbackId, screenshotId, asAdmin = false } = props

  const adminSegment = asAdmin ? '/admin' : ''

  return `${environment.VITE_API_URL}${base}${adminSegment}/feedback/${feedbackId}/screenshots/${screenshotId}`
}
