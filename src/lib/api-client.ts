import { z } from '#/lib/zod'
import { isKnownReason } from '#/i18n/messages/errors'
import type { ErrorReason } from '#/i18n/messages/errors'
import { ErrorCode, errorCodeOf } from '#/shared/domain/error-code'
import { environment } from './env'
import { failure, success } from './result'
import type { Result } from './result'

/**
 * Ujednolicony błąd z API. Backend zawsze zwraca Problem Details (RFC 9457);
 * błędy sieci i nieoczekiwane odpowiedzi mapujemy na ten sam kształt. Status HTTP
 * zamieniamy na ErrorCode tylko tutaj, więc nigdzie dalej nie porównujemy liczb.
 */
export interface ApiFailure {
  /** Rodzaj błędu, np. ErrorCode.Unauthorized, ErrorCode.Network. */
  code: ErrorCode
  /** Szczegółowy, znany kod z serwera (np. 'auth.username_taken'); null, gdy nieznany. */
  reason: ErrorReason | null
  /** Tekst z serwera: zapas, gdy powód jest nieznany tej wersji aplikacji. */
  message: string
  /** Błędy pól formularza (tylko przy walidacji). */
  fieldErrors: Record<string, Array<string>>
  traceId?: string
}

const problemDetailsSchema = z.object({
  status: z.number().optional(),
  title: z.string().optional(),
  detail: z.string().optional(),
  code: z.string().optional(),
  errors: z.record(z.string(), z.array(z.string())).optional(),
  traceId: z.string().optional(),
})

export enum HttpMethod {
  GET = 'GET',
  POST = 'POST',
  PUT = 'PUT',
  PATCH = 'PATCH',
  DELETE = 'DELETE',
}

interface RequestOptions<T> {
  method?: HttpMethod
  /** Ciało JSON; obraz (Blob) idzie dosłownie, z własnym Content-Type. */
  body?: unknown
  /** Schemat odpowiedzi — dane z API są walidowane, a nie "rzutowane na ślepo". */
  schema: z.ZodType<T>
  signal?: AbortSignal
  /** false = nie pilnuj sesji przed żądaniem ani po 401 (np. same endpointy /auth). */
  retryOnUnauthorized?: boolean
}

/**
 * Pilnowanie sesji, rejestrowane przez moduł auth. Tokeny są w ciasteczkach httpOnly,
 * więc klient nie dokleja żadnego nagłówka: dba tylko o to, żeby ciasteczko było świeże.
 */
export interface SessionGuard {
  /** Przed żądaniem: odnawia sesję, gdy access token zaraz wygaśnie (bez serii 401). */
  beforeRequest: () => Promise<void>
  /** Po 401: odnawia sesję; true = można powtórzyć żądanie. */
  onUnauthorized: () => Promise<boolean>
}

let sessionGuard: SessionGuard | null = null

export interface SetSessionGuardProps {
  guard: SessionGuard
}

export function setSessionGuard(props: SetSessionGuardProps) {
  const { guard } = props

  sessionGuard = guard
}

export const emptyResponse = z.undefined()

export interface ApiRequestProps<T> {
  path: string
  options: RequestOptions<T>
}

export async function apiRequest<T>(
  props: ApiRequestProps<T>,
): Promise<Result<ApiFailure, T>> {
  const { path, options } = props

  const {
    method = HttpMethod.GET,
    body,
    schema,
    signal,
    retryOnUnauthorized = true,
  } = options
  const headers: Record<string, string> = {}
  const isBlob = typeof Blob !== 'undefined' && body instanceof Blob
  const hasBody = body !== undefined
  if (hasBody) {
    headers['Content-Type'] = isBlob
      ? body.type || 'application/octet-stream'
      : 'application/json'
  }

  const guard = retryOnUnauthorized ? sessionGuard : null
  if (guard) {
    await guard.beforeRequest()
  }

  let response: Response

  try {
    const requestBody = isBlob
      ? body
      : hasBody
        ? JSON.stringify(body)
        : undefined

    response = await fetch(`${environment.VITE_API_URL}${path}`, {
      method,
      signal,
      credentials: 'include', // sesja w ciasteczkach httpOnly
      headers,
      body: requestBody,
    })
  } catch {
    return failure({
      error: {
        code: ErrorCode.Network,
        reason: 'network.unreachable',
        message: '',
        fieldErrors: {},
      },
    })
  }

  const payload: unknown = await response.json().catch(() => undefined)

  const errorCode = response.ok
    ? null
    : errorCodeOf({ status: response.status })
  const shouldRefresh = errorCode === ErrorCode.Unauthorized && guard
  if (shouldRefresh) {
    const isRefreshed = await guard.onUnauthorized()
    if (isRefreshed) {
      return apiRequest({
        path,
        options: { ...options, retryOnUnauthorized: false },
      })
    }
  }

  if (errorCode) {
    const problem = problemDetailsSchema.safeParse(payload)
    const data = problem.success ? problem.data : {}
    const reason = data.code ?? ''

    const isKnown = isKnownReason(reason)

    const knownReason = isKnown ? reason : null

    return failure({
      error: {
        code: errorCode,
        reason: knownReason,
        message: data.detail ?? data.title ?? '',
        fieldErrors: data.errors ?? {},
        traceId: data.traceId,
      },
    })
  }

  const parsed = schema.safeParse(payload)
  if (!parsed.success) {
    return failure({
      error: {
        code: ErrorCode.InvalidResponse,
        reason: 'response.invalid',
        message: '',
        fieldErrors: {},
      },
    })
  }

  return success({ value: parsed.data })
}

/** Błąd rzucany tylko na potrzeby TanStack Query (queryFn musi rzucać). */
export class ApiError extends Error {
  constructor(readonly details: ApiFailure) {
    super(details.message)
    this.name = 'ApiError'
  }
}

export interface FailureOfProps {
  error: unknown
}

/** Opis błędu API z dowolnego wyjątku (TanStack Query podaje `unknown`); null dla innych błędów. */
export function failureOf(props: FailureOfProps): ApiFailure | null {
  const { error } = props

  const isErrorApiError = error instanceof ApiError

  const apiFailure = isErrorApiError ? error.details : null

  return apiFailure
}

export interface HasErrorCodeProps {
  error: unknown
  code: ErrorCode
}

/** Czy wyjątek to błąd API danego rodzaju, np. `hasErrorCode(error, ErrorCode.NotFound)`. */
export const hasErrorCode = (props: HasErrorCodeProps) => {
  const { error, code } = props

  return failureOf({ error })?.code === code
}

export interface UnwrapProps<T> {
  promise: Promise<Result<ApiFailure, T>>
}

/** Zamienia Result na wartość albo wyjątek — do użycia w queryFn. */
export async function unwrap<T>(props: UnwrapProps<T>): Promise<T> {
  const { promise } = props

  const result = await promise
  if (!result.ok) {
    throw new ApiError(result.error)
  }

  return result.value
}
