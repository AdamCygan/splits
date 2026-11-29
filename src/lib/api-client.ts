import { z } from '#/lib/zod'
import { environment } from './env'
import { failure, success } from './result'
import type { Result } from './result'

/**
 * Ujednolicony błąd z API. Backend zawsze zwraca Problem Details (RFC 9457)
 * z polem "code"; błędy sieci i nieoczekiwane odpowiedzi mapujemy na ten sam kształt.
 */
export interface ApiFailure {
  /** Kod HTTP; 0 = brak połączenia z serwerem. */
  status: number
  /** Stabilny kod błędu z backendu, np. "task.not_found", "http.404". */
  code: string
  /** Komunikat do pokazania użytkownikowi. */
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

type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

interface RequestOptions<T> {
  method?: HttpMethod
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
export function setSessionGuard(guard: SessionGuard) {
  sessionGuard = guard
}

export const emptyResponse = z.undefined()

export async function apiRequest<T>(
  path: string,
  options: RequestOptions<T>,
): Promise<Result<ApiFailure, T>> {
  const {
    method = 'GET',
    body,
    schema,
    signal,
    retryOnUnauthorized = true,
  } = options
  const headers: Record<string, string> = {}
  const hasBody = body !== undefined
  if (hasBody) headers['Content-Type'] = 'application/json'
  const guard = retryOnUnauthorized ? sessionGuard : null
  if (guard) await guard.beforeRequest()

  let response: Response
  try {
    response = await fetch(`${environment.VITE_API_URL}${path}`, {
      method,
      signal,
      credentials: 'include', // sesja w ciasteczkach httpOnly
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    return failure({
      status: 0,
      code: 'network.unreachable',
      message:
        'Brak połączenia z serwerem. Sprawdź internet i spróbuj ponownie.',
      fieldErrors: {},
    })
  }

  const payload: unknown =
    response.status === 204
      ? undefined
      : await response.json().catch(() => undefined)

  const shouldRefresh = response.status === 401 && guard
  if (shouldRefresh) {
    const isRefreshed = await guard.onUnauthorized()
    if (isRefreshed) {
      return apiRequest(path, { ...options, retryOnUnauthorized: false })
    }
  }

  if (!response.ok) {
    const problem = problemDetailsSchema.safeParse(payload)
    const data = problem.success ? problem.data : {}
    return failure({
      status: response.status,
      code: data.code ?? `http.${response.status}`,
      message: data.detail ?? data.title ?? 'Coś poszło nie tak.',
      fieldErrors: data.errors ?? {},
      traceId: data.traceId,
    })
  }

  const parsed = schema.safeParse(payload)
  if (!parsed.success) {
    return failure({
      status: response.status,
      code: 'response.invalid',
      message: 'Serwer zwrócił nieoczekiwaną odpowiedź.',
      fieldErrors: {},
    })
  }

  return success(parsed.data)
}

/** Błąd rzucany tylko na potrzeby TanStack Query (queryFn musi rzucać). */
export class ApiError extends Error {
  constructor(readonly details: ApiFailure) {
    super(details.message)
    this.name = 'ApiError'
  }
}

/** Zamienia Result na wartość albo wyjątek — do użycia w queryFn. */
export async function unwrap<T>(
  promise: Promise<Result<ApiFailure, T>>,
): Promise<T> {
  const result = await promise
  if (!result.ok) throw new ApiError(result.error)
  return result.value
}
