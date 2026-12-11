/**
 * Zgoda na cookies. „necessary” = tylko niezbędne, „analytics” = także statystyki (PostHog).
 * Zmiana wersji (v1 → v2) ponownie pyta o zgodę, np. po dodaniu nowej kategorii.
 */
export const CONSENT_COOKIE = 'app_consent'
export const CONSENT_VERSION = 'v1'
export const CONSENT_MAX_AGE = 60 * 60 * 24 * 365 // 12 miesięcy

export enum Consent {
  Necessary = 'necessary',
  Analytics = 'analytics',
}

export interface ParseConsentProps {
  raw: string | undefined
}

/** Wartość ciasteczka („v1:analytics”) → zgoda; inna wersja albo śmieci = brak zgody. */
export const parseConsent = (props: ParseConsentProps): Consent | null => {
  const { raw } = props

  const [version, value] = (raw ?? '').split(':')
  const isOutdated = version !== CONSENT_VERSION
  if (isOutdated) {
    return null
  }

  const isAnalyticsOrNecessary =
    value === Consent.Analytics || value === Consent.Necessary

  const consent = isAnalyticsOrNecessary ? value : null

  return consent
}
