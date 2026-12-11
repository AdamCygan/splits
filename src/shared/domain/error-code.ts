/**
 * Rodzaj błędu, wspólny dla serwera i przeglądarki. Serwer wybiera go przy `new ApiError`
 * (i tylko tu zamienia go na status HTTP), a api-client odtwarza go ze statusu odpowiedzi
 * w jednym miejscu. Reszta aplikacji porównuje `ErrorCode.Unauthorized`, nigdy `=== 401`.
 *
 * Szczegół (np. „nazwa zajęta”) niesie osobny, też typowany kod: ErrorReason ze słownika błędów.
 */
export enum ErrorCode {
  /** Złe dane wejściowe (400). */
  Validation = 'validation',
  /** Brak ważnej sesji albo złe dane logowania (401). */
  Unauthorized = 'unauthorized',
  /** Zalogowany, ale bez prawa do tej akcji (403). */
  Forbidden = 'forbidden',
  /** Nie ma takiego zasobu albo adresu (404). */
  NotFound = 'not_found',
  /** Stan nie pozwala na zmianę, np. zajęta nazwa (409). */
  Conflict = 'conflict',
  /** Za dużo danych w jednym żądaniu (413). */
  PayloadTooLarge = 'payload_too_large',
  /** Za dużo prób w krótkim czasie (429). */
  RateLimited = 'rate_limited',
  /** Nieoczekiwany błąd serwera (500). */
  Server = 'server',
  /** Usługa zewnętrzna (Stripe, Google, e-mail) odpowiedziała błędem (502). */
  UpstreamFailed = 'upstream_failed',
  /** Funkcja chwilowo albo w tej konfiguracji niedostępna (503). */
  Unavailable = 'unavailable',
  /** Tylko przeglądarka: brak połączenia z serwerem. */
  Network = 'network',
  /** Tylko przeglądarka: odpowiedź nie pasuje do oczekiwanego schematu. */
  InvalidResponse = 'invalid_response',
}

/** Kody, które może zwrócić serwer (dwa ostatnie powstają tylko w przeglądarce). */
export type ServerErrorCode = Exclude<
  ErrorCode,
  ErrorCode.Network | ErrorCode.InvalidResponse
>

/** Jedyne miejsce, gdzie rodzaj błędu spotyka się ze statusem HTTP. */
const statusByCode = {
  [ErrorCode.Validation]: 400,
  [ErrorCode.Unauthorized]: 401,
  [ErrorCode.Forbidden]: 403,
  [ErrorCode.NotFound]: 404,
  [ErrorCode.Conflict]: 409,
  [ErrorCode.PayloadTooLarge]: 413,
  [ErrorCode.RateLimited]: 429,
  [ErrorCode.Server]: 500,
  [ErrorCode.UpstreamFailed]: 502,
  [ErrorCode.Unavailable]: 503,
} as const satisfies Record<ServerErrorCode, number>

export type ErrorStatus = (typeof statusByCode)[ServerErrorCode]

export interface HttpStatusOfProps {
  code: ServerErrorCode
}

export const httpStatusOf = (props: HttpStatusOfProps): ErrorStatus => {
  const { code } = props

  return statusByCode[code]
}

const codeByStatus = new Map<number, ServerErrorCode>(
  Object.entries(statusByCode).map(([code, status]) => [
    status,
    code as ServerErrorCode,
  ]),
)

/** Od tego statusu błąd leży po stronie serwera (5xx). */
const FIRST_SERVER_STATUS = 500

export interface ErrorCodeOfProps {
  status: number
}

/** Status HTTP odpowiedzi → rodzaj błędu; nieznane 5xx to błąd serwera, inne 4xx to złe dane. */
export function errorCodeOf(props: ErrorCodeOfProps): ServerErrorCode {
  const { status } = props

  const known = codeByStatus.get(status)
  if (known) {
    return known
  }

  const isServerStatus = status >= FIRST_SERVER_STATUS

  const errorCode = isServerStatus ? ErrorCode.Server : ErrorCode.Validation

  return errorCode
}

const serverSideCodes = new Set<ErrorCode>([
  ErrorCode.Server,
  ErrorCode.UpstreamFailed,
  ErrorCode.Unavailable,
])

/** Błąd po naszej stronie albo usługi zewnętrznej, a nie w danych czy uprawnieniach użytkownika. */
export const isServerSide = (code: ErrorCode) => serverSideCodes.has(code)
