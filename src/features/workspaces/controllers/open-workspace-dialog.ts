import { useEffect } from 'react'

const OPEN_EVENT = 'ph:workspace-new'

/** Otwiera okno „Nowa przestrzeń” z dowolnego miejsca (przełącznik, paleta, ustawienia). */
export function openNewWorkspace() {
  window.dispatchEvent(new CustomEvent(OPEN_EVENT))
}

export interface NewWorkspaceRequestsProps {
  onOpen: () => void
}

/** Nasłuch na prośby o otwarcie okna nowej przestrzeni. */
export function useNewWorkspaceRequests(props: NewWorkspaceRequestsProps) {
  const { onOpen } = props

  useEffect(() => {
    window.addEventListener(OPEN_EVENT, onOpen)

    return () => window.removeEventListener(OPEN_EVENT, onOpen)
  }, [onOpen])
}
