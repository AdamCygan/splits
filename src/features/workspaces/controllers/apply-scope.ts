import { useCallback, useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { resolveApply } from '../domain/workspaces'
import type { ApplyKind, ApplyTarget } from '../domain/workspaces'
import { workspacesQuery } from '../data/client/queries'
import { ApplyPreference } from '#/shared/domain/apply'

const ASK_EVENT = 'ph:apply-ask'

export interface ApplyRequest {
  kind: ApplyKind
  resolve: (target: ApplyTarget | null) => void
}

interface AskDetail extends ApplyRequest {
  handled: boolean
}

export interface AskApplyProps {
  kind: ApplyKind
}

/**
 * Pyta (oknem), czy zmiana ma trafić tylko do bieżącej przestrzeni, czy do wszystkich.
 * null = użytkownik zrezygnował. Bez okna na stronie (np. w testach) zostaje bieżąca.
 */
export function askApply(props: AskApplyProps) {
  const { kind } = props

  return new Promise<ApplyTarget | null>((resolve) => {
    const detail: AskDetail = { kind, resolve, handled: false }

    window.dispatchEvent(new CustomEvent(ASK_EVENT, { detail }))

    if (!detail.handled) {
      resolve(ApplyPreference.This)
    }
  })
}

export interface ApplyRequestsProps {
  onAsk: (request: ApplyRequest) => void
}

/** Nasłuch pytań „gdzie zastosować” (okno w układzie panelu). */
export function useApplyRequests(props: ApplyRequestsProps) {
  const { onAsk } = props

  useEffect(() => {
    const listener = (event: Event) => {
      const detail = (event as CustomEvent<AskDetail>).detail

      detail.handled = true
      onAsk({ kind: detail.kind, resolve: detail.resolve })
    }

    window.addEventListener(ASK_EVENT, listener)

    return () => window.removeEventListener(ASK_EVENT, listener)
  }, [onAsk])
}

/**
 * Gdzie trafi zmiana danego rodzaju: jedna przestrzeń albo zapamiętany wybór rozstrzygają
 * od razu, w przeciwnym razie pytamy. null = zmiana anulowana.
 */
export function useApplyTarget() {
  const { data } = useQuery(workspacesQuery)

  return useCallback(
    async (kind: ApplyKind): Promise<ApplyTarget | null> => {
      if (!data) {
        return ApplyPreference.This
      }

      return (
        resolveApply({
          prefs: data.prefs.apply,
          kind,
          workspaceCount: data.items.length,
        }) ?? askApply({ kind })
      )
    },
    [data],
  )
}
