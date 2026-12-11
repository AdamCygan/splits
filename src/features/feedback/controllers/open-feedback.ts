import { useEffect } from 'react'
import { FeedbackKind } from '../domain/feedback'

const OPEN_EVENT = 'ph:feedback'

export interface OpenFeedbackProps {
  kind?: FeedbackKind
}

/** Otwiera okno „Zgłoś problem / pomysł” z dowolnego miejsca (menu, paleta, strona Pomoc). */
export function openFeedback(props: OpenFeedbackProps = {}) {
  const { kind = FeedbackKind.Bug } = props

  window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: kind }))
}

export interface FeedbackRequestsProps {
  onOpen: (kind: FeedbackKind) => void
}

/** Nasłuch na prośby o otwarcie okna zgłoszenia. */
export function useFeedbackRequests(props: FeedbackRequestsProps) {
  const { onOpen } = props

  useEffect(() => {
    const listener = (event: Event) =>
      onOpen((event as CustomEvent<FeedbackKind>).detail)

    window.addEventListener(OPEN_EVENT, listener)

    return () => window.removeEventListener(OPEN_EVENT, listener)
  }, [onOpen])
}
