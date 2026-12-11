import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { QueryKey } from '@tanstack/react-query'
import { failureOf, unwrap } from '#/lib/api-client'
import type { R } from '#/shared/data/http'
import { toast } from 'sonner'
import { useFailureHandler } from './failures'

interface MutationOptions<TVars, TData> {
  /** Które dane odświeżyć po sukcesie. */
  invalidate: ReadonlyArray<QueryKey>
  /** Komunikat po sukcesie (toast, ogłaszany też czytnikom ekranu). */
  success?: string | ((data: TData, variables: TVars) => string)
  onSuccess?: (data: TData, variables: TVars) => void
}

export interface DataMutationProps<TVars, TData> {
  callback: (variables: TVars) => R<TData>
  options: MutationOptions<TVars, TData>
}

/**
 * Mutacja na warstwie danych: Result → wyjątek dla TanStack Query, odświeżenie danych,
 * toast z potwierdzeniem. Błędy pól (fieldErrors) zostają dla formularza; inne błędy dostają toast.
 */
export function useDataMutation<TVars, TData>(
  props: DataMutationProps<TVars, TData>,
) {
  const { callback, options } = props

  const queryClient = useQueryClient()
  const handleFailure = useFailureHandler()

  return useMutation({
    mutationFn: (variables: TVars) => unwrap({ promise: callback(variables) }),
    onSuccess: async (result, variables) => {
      await Promise.all(
        options.invalidate.map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      )
      const success = options.success
      const isSuccessFunction = typeof success === 'function'

      const message = isSuccessFunction ? success(result, variables) : success
      if (message) {
        toast.success(message)
      }

      options.onSuccess?.(result, variables)
    },
    onError: handleFailure,
  })
}

export interface MutationFieldErrorProps {
  error: unknown
  field: string
}

/** Błąd konkretnego pola z nieudanej mutacji (do wyświetlenia pod polem). */
export function mutationFieldError(
  props: MutationFieldErrorProps,
): string | null {
  const { error, field } = props

  const failure = failureOf({ error })
  if (!failure) {
    return null
  }

  const entry = Object.entries(failure.fieldErrors).find(
    ([key]) => key.toLowerCase() === field.toLowerCase(),
  )

  return entry?.[1][0] ?? null
}
