import { useEffect } from 'react'

export interface UnsavedWarningProps {
  dirty: boolean
}

/** Ostrzega przed opuszczeniem strony z niezapisanymi zmianami (zamknięcie karty). */
export function useUnsavedWarning(props: UnsavedWarningProps) {
  const { dirty } = props

  useEffect(() => {
    if (!dirty) {
      return
    }

    const handler = (beforeUnloadEvent: BeforeUnloadEvent) => {
      beforeUnloadEvent.preventDefault()
    }

    window.addEventListener('beforeunload', handler)

    return () => window.removeEventListener('beforeunload', handler)
  }, [dirty])
}
