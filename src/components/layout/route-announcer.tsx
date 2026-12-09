import { useEffect, useRef, useState } from 'react'
import { useRouter } from '@tanstack/react-router'

/**
 * Dostępność nawigacji w SPA: po przejściu na nową stronę czytnik ekranu ogłasza
 * jej tytuł, a fokus wraca na początek treści (#main), tak jak przy zwykłym przeładowaniu.
 */
export function RouteAnnouncer() {
  const router = useRouter()
  const [message, setMessage] = useState('')
  const lastPath = useRef<string | null>(null)

  useEffect(() => {
    return router.subscribe('onResolved', ({ toLocation, pathChanged }) => {
      const path = toLocation.pathname
      const isFirstRender = lastPath.current === null
      if (isFirstRender) {
        lastPath.current = path

        return
      }

      const isSamePage = !pathChanged || lastPath.current === path
      if (isSamePage) {
        return
      }

      lastPath.current = path
      // Tytuł ustawia HeadContent; dajemy mu jedną klatkę.
      requestAnimationFrame(() => {
        setMessage(document.title)
        // Nowa strona sama ustawiła fokus w polu (np. „Zapisz czas” z palety): zostawiamy go.
        const main = document.getElementById('main')
        const focused = document.activeElement
        const fieldFocused =
          focused instanceof HTMLElement &&
          main?.contains(focused) &&
          focused.matches('input, textarea, select')
        const shouldFocusMain = !toLocation.hash && !fieldFocused
        if (shouldFocusMain) {
          main?.focus({ preventScroll: true })
        }
      })
    })
  }, [router])

  return (
    <div aria-live="polite" aria-atomic="true" className="sr-only">
      {message}
    </div>
  )
}
