import { useId } from 'react'
import type { ComponentProps, ReactNode } from 'react'
import { Input } from '#/components/ui/input'
import { Label } from '#/components/ui/label'

export interface ErrorMessagesProps {
  errors: ReadonlyArray<unknown>
}

/** Błąd walidacji z TanStack Form (Zod zwraca obiekty z message) albo z serwera (string). */
export function errorMessages(props: ErrorMessagesProps): Array<string> {
  const { errors } = props

  const messages = errors
    .map((error) => {
      const isErrorString = typeof error === 'string'
      const hasMessage =
        error &&
        typeof error === 'object' &&
        'message' in error &&
        typeof error.message === 'string'

      const errorMessage = isErrorString
        ? error
        : hasMessage
          ? error.message
          : null

      return errorMessage
    })
    .filter((error): error is string => error !== null)

  return [...new Set(messages)]
}

interface TextFieldProps extends Omit<ComponentProps<typeof Input>, 'id'> {
  label: string
  errors: Array<string>
  hint?: ReactNode
  labelAction?: ReactNode
}

/** Pole tekstowe z etykietą, podpowiedzią i błędami podpiętymi przez aria-describedby. */
export function TextField(props: TextFieldProps) {
  const { label, errors, hint, labelAction, ...inputProps } = props

  const id = useId()
  const lengthItem = errors.length ? `${id}-error` : null
  const hintItem = hint ? `${id}-hint` : null

  const describedBy = [lengthItem, hintItem].filter(Boolean).join(' ')

  const hasHintAndNoErrors = hint && errors.length === 0
  const hasErrors = errors.length > 0

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <Label htmlFor={id}>{label}</Label>
        {labelAction}
      </div>
      <Input
        id={id}
        aria-invalid={errors.length > 0 || undefined}
        aria-describedby={describedBy || undefined}
        {...inputProps}
      />
      {hasHintAndNoErrors && (
        <p id={`${id}-hint`} className="text-sm text-ink-soft">
          {hint}
        </p>
      )}
      {hasErrors && (
        <ul id={`${id}-error`} className="space-y-0.5 text-sm text-destructive">
          {errors.map((error) => (
            <li key={error}>{error}</li>
          ))}
        </ul>
      )}
    </div>
  )
}

export interface FormAlertProps {
  children: ReactNode
}

/** Komunikat dla całego formularza (np. zły login/hasło, brak połączenia). */
export function FormAlert(props: FormAlertProps) {
  const { children } = props

  return (
    <div
      role="alert"
      className="rounded-lg border border-destructive/30 bg-destructive/5 px-3.5 py-3 text-sm text-destructive"
    >
      {children}
    </div>
  )
}
