import { useCallback } from 'react'
import type { QueryKey } from '@tanstack/react-query'
import { useMessages } from '#/i18n/context'
import { workspacesMessages } from '#/i18n/messages/workspaces'
import type { R } from '#/shared/data/http'
import { useDataMutation } from '#/shared/data/mutations'
import type { ApplyKind } from '../domain/workspaces'
import { useApplyTarget } from './apply-scope'
import { ApplyPreference } from '#/shared/domain/apply'
import type { ApplyTo } from '#/shared/domain/apply'

interface Applied<TVars> {
  variables: TVars
  apply: ApplyTo
}

/** Wywołanie zwrotne jednego `mutate` (jak w TanStack Query). */
export interface MutateCallbacks<TVars, TData> {
  onSuccess?: (data: TData, variables: TVars) => void
}

export interface ApplyMutationOptions<TVars, TData> {
  invalidate: ReadonlyArray<QueryKey>
  success?: string | ((data: TData, variables: TVars) => string)
  onSuccess?: (data: TData, variables: TVars) => void
  /** Czy ta zmiana w ogóle dotyczy rzeczy z przestrzeni (np. sam język: nie pytamy). */
  asks?: (variables: TVars) => boolean
}

export interface ApplyMutationProps<TVars, TData> {
  kind: ApplyKind
  callback: (variables: TVars, apply: ApplyTo) => R<TData>
  options: ApplyMutationOptions<TVars, TData>
}

/**
 * Mutacja zmiany, która może trafić do wszystkich przestrzeni (dni wolne, sprinty, rodzaje
 * pracy…). `mutate` najpierw ustala, gdzie ją zastosować (zapamiętany wybór albo pytanie),
 * a anulowane pytanie nic nie zapisuje. Komunikat po zapisie mówi, gdy zmiana poszła wszędzie.
 */
export function useApplyMutation<TVars, TData>(
  props: ApplyMutationProps<TVars, TData>,
) {
  const { kind, callback, options } = props

  const messages = useMessages({ dictionary: workspacesMessages }).apply
  const target = useApplyTarget()
  const { success, onSuccess, asks } = options
  const successText = success
    ? (data: TData, applied: Applied<TVars>) => {
        const isSuccessFunction = typeof success === 'function'

        const text = isSuccessFunction
          ? success(data, applied.variables)
          : success

        const isAllApply = applied.apply === ApplyPreference.All

        const appliedText = isAllApply ? `${text} ${messages.suffix}` : text

        return appliedText
      }
    : undefined
  const appliedOnSuccess = onSuccess
    ? (data: TData, applied: Applied<TVars>) =>
        onSuccess(data, applied.variables)
    : undefined

  const inner = useDataMutation({
    callback: (props: Applied<TVars>) => {
      const { variables, apply } = props

      return callback(variables, apply)
    },
    options: {
      invalidate: options.invalidate,
      success: successText,
      onSuccess: appliedOnSuccess,
    },
  })
  const { mutate: run, mutateAsync: runAsync } = inner
  const resolve = useCallback(
    async (variables: TVars) => {
      const skipsQuestion = asks && !asks(variables)

      const resolvedTarget = skipsQuestion ? ApplyPreference.This : target(kind)

      return resolvedTarget
    },
    [asks, target, kind],
  )
  const mutate = useCallback(
    (variables: TVars, call?: MutateCallbacks<TVars, TData>) => {
      void resolve(variables).then((apply) => {
        if (!apply) {
          return
        }

        const callbacks = call?.onSuccess
          ? { onSuccess: (data: TData) => call.onSuccess?.(data, variables) }
          : undefined

        run({ variables, apply }, callbacks)
      })
    },
    [resolve, run],
  )
  const mutateAsync = useCallback(
    async (variables: TVars) => {
      const apply = await resolve(variables)

      const pendingRun = apply ? runAsync({ variables, apply }) : undefined

      return pendingRun
    },
    [resolve, runAsync],
  )

  return {
    isPending: inner.isPending,
    isSuccess: inner.isSuccess,
    error: inner.error,
    reset: inner.reset,
    mutate,
    mutateAsync,
  }
}
