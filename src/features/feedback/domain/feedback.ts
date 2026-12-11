/** Rodzaj zgłoszenia z aplikacji. */
export enum FeedbackKind {
  Bug = 'bug',
  Idea = 'idea',
  Question = 'question',
}

export const FEEDBACK_KINDS = Object.values(FeedbackKind)

/** Stan zgłoszenia: nowe → w toku → zrobione albo odrzucone. */
export enum FeedbackStatus {
  New = 'new',
  InProgress = 'in_progress',
  Done = 'done',
  Dismissed = 'dismissed',
}

export const FEEDBACK_STATUSES = Object.values(FeedbackStatus)

/** Filtry skrzynki poza stanami: niezałatwione (nowe i w toku) albo wszystkie. */
export enum FeedbackInboxFilter {
  Open = 'open',
  All = 'all',
}

export const FEEDBACK_MESSAGE = { min: 5, max: 4000 } as const
export const FEEDBACK_REPLY_MAX = 4000

export interface IsOpenFeedbackProps {
  status: FeedbackStatus
}

/** Zgłoszenie czeka na reakcję (nowe albo w toku). */
export const isOpenFeedback = (props: IsOpenFeedbackProps) => {
  const { status } = props

  return status === FeedbackStatus.New || status === FeedbackStatus.InProgress
}

export interface FeedbackPageProps {
  path: string
}

/**
 * Strona, z której przyszło zgłoszenie: sama ścieżka, bez parametrów i fragmentu
 * (w adresie bywają tokeny, np. reset hasła czy potwierdzenie e-maila).
 */
export const feedbackPage = (props: FeedbackPageProps) => {
  const { path } = props

  return (path.split(/[?#]/)[0] ?? '').slice(0, 300) || '/'
}

export interface FeedbackUserAgentProps {
  userAgent: string
}

/** Przeglądarka i system skrócone do rozsądnej długości (do odtworzenia błędu). */
export const feedbackUserAgent = (props: FeedbackUserAgentProps) => {
  const { userAgent } = props

  return userAgent.trim().slice(0, 300)
}

export enum FeedbackMessageError {
  TooShort = 'tooShort',
  TooLong = 'tooLong',
}

export interface FeedbackMessageErrorProps {
  message: string
}

/** Treść zgłoszenia: po przycięciu spacji 5–4000 znaków. */
export function feedbackMessageError(
  props: FeedbackMessageErrorProps,
): FeedbackMessageError | null {
  const { message } = props

  const length = message.trim().length
  const isTooShort = length < FEEDBACK_MESSAGE.min
  if (isTooShort) {
    return FeedbackMessageError.TooShort
  }

  const isTooLong = length > FEEDBACK_MESSAGE.max
  if (isTooLong) {
    return FeedbackMessageError.TooLong
  }

  return null
}

const BROWSER_NAMES: Readonly<Record<string, string>> = {
  Edg: 'Edge',
  OPR: 'Opera',
}

export interface BrowserLabelProps {
  userAgent: string
}

/** Krótki opis przeglądarki do podglądu przed wysłaniem (np. „Chrome 131, Windows”). */
export function browserLabel(props: BrowserLabelProps) {
  const { userAgent } = props

  // Edge i Opera podają też „Chrome/…”, więc sprawdzamy je najpierw.
  const browser = ['Edg', 'OPR', 'Firefox', 'Chrome', 'Safari']
    .map((name) => new RegExp(`(${name})/(\\d+)`).exec(userAgent))
    .find(Boolean)
  const operatingSystem = /Windows|Mac OS X|Android|iPhone|iPad|Linux/
    .exec(userAgent)?.[0]
    ?.replace('Mac OS X', 'macOS')
  const name = browser
    ? `${BROWSER_NAMES[browser[1]!] ?? browser[1]} ${browser[2]}`
    : null

  return (
    [name, operatingSystem].filter(Boolean).join(', ') || userAgent.slice(0, 40)
  )
}
