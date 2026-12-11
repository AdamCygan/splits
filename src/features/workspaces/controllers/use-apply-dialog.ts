import { useCallback, useState } from 'react'
import type { ApplyKind, ApplyTarget } from '../domain/workspaces'
import { useApplyRequests } from './apply-scope'
import type { ApplyRequest } from './apply-scope'
import { useSavePrefs, useWorkspaces } from './use-workspaces'
import { ApplyPreference } from '#/shared/domain/apply'

export interface FinishProps {
  target: ApplyTarget | null
}

/**
 * Okno „Zastosować we wszystkich przestrzeniach?”: wybór, zapamiętanie wyboru dla tego
 * rodzaju zmian i odpowiedź dla mutacji, która czeka na decyzję.
 */
export function useApplyDialog() {
  const { items, current } = useWorkspaces()
  const savePrefs = useSavePrefs()
  const [request, setRequest] = useState<ApplyRequest | null>(null)
  const [choice, setChoice] = useState<ApplyTarget>(ApplyPreference.This)
  const [remember, setRemember] = useState(false)

  useApplyRequests({
    onAsk: useCallback((next: ApplyRequest) => {
      setChoice(ApplyPreference.This)
      setRemember(false)
      setRequest(next)
    }, []),
  })

  const finish = (props: FinishProps) => {
    const { target } = props

    if (!request) {
      return
    }

    const remembersChoice = target && remember
    if (remembersChoice) {
      savePrefs.mutate({ apply: { [request.kind]: target } })
    }

    request.resolve(target)
    setRequest(null)
  }

  const kind = request?.kind ?? null
  const open = request !== null
  const currentName = current?.name ?? ''
  const confirm = () => finish({ target: choice })
  const cancel = () => finish({ target: null })

  return {
    kind,
    open,
    count: items.length,
    currentName,
    choice,
    setChoice,
    remember,
    setRemember,
    confirm,
    cancel,
  }
}

export type ApplyDialogModel = ReturnType<typeof useApplyDialog>
export type { ApplyKind }
