/**
 * Result<Failure, Success> — jawny wynik operacji zamiast rzucania wyjątków.
 *
 *   const result = await createTimeEntry(input)
 *   if (!result.ok) return showError(result.error)   // TS wie, że to Failure
 *   result.value                                     // TS wie, że to Success
 */
export interface Success<TValue> {
  readonly ok: true
  readonly value: TValue
}
export interface Failure<TError> {
  readonly ok: false
  readonly error: TError
}
export type Result<TError, TValue> = Failure<TError> | Success<TValue>

export interface SuccessProps<TValue> {
  value: TValue
}

export const success = <TValue>(
  props: SuccessProps<TValue>,
): Success<TValue> => {
  const { value } = props

  return {
    ok: true,
    value,
  }
}

export interface FailureProps<TError> {
  error: TError
}

export const failure = <TError>(
  props: FailureProps<TError>,
): Failure<TError> => {
  const { error } = props

  return {
    ok: false,
    error,
  }
}

export const isSuccess = <TError, TValue>(
  result: Result<TError, TValue>,
): result is Success<TValue> => result.ok

export const isFailure = <TError, TValue>(
  result: Result<TError, TValue>,
): result is Failure<TError> => !result.ok

export interface MatchHandlers<TError, TValue, TOut> {
  success: (value: TValue) => TOut
  failure: (error: TError) => TOut
}

export interface MatchProps<TError, TValue, TOut> {
  result: Result<TError, TValue>
  handlers: MatchHandlers<TError, TValue, TOut>
}

export function match<TError, TValue, TOut>(
  props: MatchProps<TError, TValue, TOut>,
): TOut {
  const { result, handlers } = props

  const handled = result.ok
    ? handlers.success(result.value)
    : handlers.failure(result.error)

  return handled
}

export interface MapProps<TError, TValue, TOut> {
  result: Result<TError, TValue>
  callback: (value: TValue) => TOut
}

export function map<TError, TValue, TOut>(
  props: MapProps<TError, TValue, TOut>,
): Result<TError, TOut> {
  const { result, callback } = props

  const mapped = result.ok ? success({ value: callback(result.value) }) : result

  return mapped
}

export interface MapErrorProps<TError, TOutError, TValue> {
  result: Result<TError, TValue>
  callback: (error: TError) => TOutError
}

export function mapError<TError, TOutError, TValue>(
  props: MapErrorProps<TError, TOutError, TValue>,
): Result<TOutError, TValue> {
  const { result, callback } = props

  const mapped = result.ok ? result : failure({ error: callback(result.error) })

  return mapped
}

export interface UnwrapOrProps<TError, TValue> {
  result: Result<TError, TValue>
  fallback: TValue
}

export function unwrapOr<TError, TValue>(
  props: UnwrapOrProps<TError, TValue>,
): TValue {
  const { result, fallback } = props

  const value = result.ok ? result.value : fallback

  return value
}
