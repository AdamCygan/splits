import { z } from '#/lib/zod'
import { LIMITS, USERNAME_RE } from '#/features/task-types/domain/rules'
import { fmt } from '#/i18n/format'
import type { AuthMessages } from '#/i18n/messages/auth'

export interface PasswordSchemaProps {
  validationMessages: AuthMessages['validation']
}

/**
 * Schematy formularzy auth z komunikatami w języku użytkownika.
 * Te same reguły egzekwuje API (FluentValidation) i baza (CHECK).
 */
export function passwordSchema({ validationMessages }: PasswordSchemaProps) {
  return z
    .string()
    .min(
      LIMITS.passwordMin,
      fmt({
        template: validationMessages.passwordMin,
        variables: { min: LIMITS.passwordMin },
      }),
    )
    .max(
      LIMITS.passwordMax,
      fmt({
        template: validationMessages.passwordMax,
        variables: { max: LIMITS.passwordMax },
      }),
    )
    .regex(/\p{L}/u, validationMessages.passwordLetter)
    .regex(/[0-9]/, validationMessages.passwordDigit)
}

export interface LoginSchemaProps {
  validationMessages: AuthMessages['validation']
}

export function loginSchema({ validationMessages }: LoginSchemaProps) {
  return z.object({
    login: z.string().trim().min(1, validationMessages.loginRequired),
    password: z.string().min(1, validationMessages.passwordRequired),
  })
}

export type LoginForm = z.infer<ReturnType<typeof loginSchema>>

export interface RegisterSchemaProps {
  validationMessages: AuthMessages['validation']
}

export function registerSchema({ validationMessages }: RegisterSchemaProps) {
  return z.object({
    username: z.string().trim().regex(USERNAME_RE, validationMessages.username),
    email: z.email(validationMessages.email),
    password: passwordSchema({ validationMessages }),
    acceptTerms: z.boolean().refine((value) => value, validationMessages.terms),
  })
}

export type RegisterForm = z.infer<ReturnType<typeof registerSchema>>

export interface ForgotPasswordSchemaProps {
  validationMessages: AuthMessages['validation']
}

export function forgotPasswordSchema({
  validationMessages,
}: ForgotPasswordSchemaProps) {
  return z.object({ email: z.email(validationMessages.email) })
}
