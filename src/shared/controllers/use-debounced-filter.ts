import { useEffect } from 'react'
import { useRouter } from '@tanstack/react-router'

export interface DebouncedFilterProps {
  apply: (() => void) | null
  delay: number
  dependencies: ReadonlyArray<unknown>
}

/**
 * Opóźniony zapis filtra w adresie strony (np. wyszukiwanie po wpisaniu). Jeśli w międzyczasie
 * użytkownik przeszedł na inną stronę (np. kliknął konto na liście), zapis się nie wykona,
 * więc spóźniona zmiana adresu nie cofa go na listę.
 */
export function useDebouncedFilter(props: DebouncedFilterProps) {
  const { apply, delay, dependencies } = props

  const router = useRouter()

  useEffect(() => {
    if (!apply) {
      return
    }

    const path = router.latestLocation.pathname
    const timer = setTimeout(() => {
      const isSamePage = router.latestLocation.pathname === path
      if (isSamePage) {
        apply()
      }
    }, delay)

    return () => clearTimeout(timer)
    // apply zmienia się z każdym renderem; reagujemy tylko na deps.
  }, dependencies)
}
