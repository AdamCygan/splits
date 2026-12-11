import type { Locale } from '#/i18n/config'
import { errorMessages } from '#/i18n/messages/errors'
import { ErrorCode, httpStatusOf } from '#/shared/domain/error-code'
import type { ErrorStatus, ServerErrorCode } from '#/shared/domain/error-code'
import { ErrorReason } from '#/shared/domain/error-reason'

interface PostgresErrorFields {
  code?: string
  constraint?: string
}

interface ErrorWithCause {
  cause?: PostgresErrorFields
}

/**
 * Błąd domenowy: szczegółowy powód (taki sam jak w słowniku errors.ts), rodzaj błędu
 * (ErrorCode, z którego wynika status HTTP) i opcjonalne pole formularza. Jeden handler
 * (api.onError) zamienia go na Problem Details (RFC 9457), które rozumie api-client.
 */
export class ApiError extends Error {
  readonly status: ErrorStatus

  constructor(
    readonly reason: ErrorReason,
    readonly code: ServerErrorCode = ErrorCode.Validation,
    readonly field?: string,
  ) {
    super(reason)
    this.name = 'ApiError'
    this.status = httpStatusOf({ code })
  }
}

export const notFound = () =>
  new ApiError(ErrorReason.NotFound, ErrorCode.NotFound)
export interface InvalidProps {
  field?: string
}

export const invalid = (props: InvalidProps = {}) => {
  const { field } = props

  return new ApiError(
    ErrorReason.ValidationInvalid,
    ErrorCode.Validation,
    field,
  )
}

export interface ConflictProps {
  reason: ErrorReason
  field?: string
}

export const conflict = (props: ConflictProps) => {
  const { reason, field } = props

  return new ApiError(reason, ErrorCode.Conflict, field)
}

export interface ProblemProps {
  locale: Locale
  reason: ErrorReason
  code: ServerErrorCode
  fields?: Array<string>
  traceId?: string
}

/** Problem Details: `code` na łączu to szczegółowy powód, a rodzaj błędu wynika ze statusu. */
export function problem(props: ProblemProps) {
  const { locale, reason, code, fields = [], traceId } = props

  const message = errorMessages[locale][reason]

  const status = httpStatusOf({ code })
  const errors = Object.fromEntries(fields.map((field) => [field, [message]]))

  return {
    type: 'about:blank',
    title: message,
    status,
    detail: message,
    code: reason,
    errors,
    traceId,
  }
}

export interface FromDatabaseErrorProps {
  error: unknown
}

/** Naruszenia ograniczeń w Postgresie (np. równoległe żądania) zamieniamy na czytelne błędy. */
export function fromDatabaseError(
  props: FromDatabaseErrorProps,
): ApiError | null {
  const { error } = props

  const postgres =
    (error as ErrorWithCause).cause ?? (error as PostgresErrorFields)
  const isUniqueViolation = postgres.code === '23505'
  if (isUniqueViolation) {
    const character = postgres.constraint ?? ''
    const isUsernameTaken = character.includes('username')
    if (isUsernameTaken) {
      return conflict({
        reason: ErrorReason.AuthUsernameTaken,
        field: 'username',
      })
    }

    const isEmailTaken = character.includes('email')
    if (isEmailTaken) {
      return conflict({ reason: ErrorReason.AuthEmailTaken, field: 'email' })
    }

    const isHotkeyTaken = character.includes('hotkey')
    if (isHotkeyTaken) {
      return conflict({ reason: ErrorReason.HotkeyTaken, field: 'hotkey' })
    }

    const isProjectKeyTaken = character === 'projects_key_key'
    if (isProjectKeyTaken) {
      return conflict({ reason: ErrorReason.KeyTaken, field: 'key' })
    }

    const isNameTaken = character.includes('name')
    if (isNameTaken) {
      return conflict({ reason: ErrorReason.NameTaken, field: 'name' })
    }

    return conflict({ reason: ErrorReason.ValidationInvalid })
  }

  const isInvalidValue =
    postgres.code === '23514' ||
    postgres.code === '22P02' ||
    postgres.code === '22007'
  if (isInvalidValue) {
    return invalid()
  }

  const isMissingReference = postgres.code === '23503'
  if (isMissingReference) {
    return invalid()
  }

  return null
}
