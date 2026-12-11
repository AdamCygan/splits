import type { Locale } from '#/i18n/config'
import { z } from '#/lib/zod'
import { idSchema } from '#/shared/data/dto'

/** Wynik linku z e-maila: potwierdzony adres albo zmieniony e-mail. */
export enum EmailConfirmationKind {
  Verified = 'verified',
  Changed = 'changed',
}

/** Kontrakt API (auth): typy DTO i schematy Zod sprawdzające odpowiedzi serwera. */

export enum PlanCode {
  Free = 'free',
  Pro = 'pro',
  Lifetime = 'lifetime',
}

export interface User {
  id: string
  username: string
  email: string
  displayName: string
  /** Role jako flagi bitowe (Role z shared/domain/roles), np. 5 = klient i administrator. */
  roles: number
  plan: PlanCode
  /** false = konto założone przez Google, bez hasła. */
  hasPassword: boolean
  /** Konto demo z przykładowymi danymi (bez zakupów i zmian konta, usuwane po 24 h). */
  isDemo: boolean
  /** Adres potwierdzony linkiem z e-maila (albo przez Google). */
  emailVerified: boolean
}

/**
 * Sesja widziana przez przeglądarkę. Tokeny są tylko w ciasteczkach httpOnly (BFF),
 * więc odpowiedź niesie wyłącznie konto i czas życia access tokenu.
 */
export interface AuthSession {
  expiresAt: string
  /** Sekundy do wygaśnięcia access tokenu: liczone od chwili odpowiedzi, niezależnie od zegara komputera. */
  expiresIn: number
  user: User
}

export interface MfaChallenge {
  mfaRequired: true
  mfaToken: string
}

/** Wynik logowania hasłem: sesja albo prośba o kod 2FA (bilet ważny 5 min). */
export type LoginResult = AuthSession | MfaChallenge

export interface RegisterInput {
  username: string
  email: string
  password: string
  locale: Locale
  /** Strefa IANA przeglądarki: od niej zależy „dziś” i sprinty. */
  timezone?: string
}

export interface LoginInput {
  login: string
  password: string
}

export const planSchema = z.enum(PlanCode)

export const userSchema = z.object({
  id: idSchema,
  username: z.string(),
  email: z.string(),
  displayName: z.string(),
  roles: z.number().int(),
  plan: planSchema,
  hasPassword: z.boolean(),
  isDemo: z.boolean().default(false),
  emailVerified: z.boolean().default(true),
})

export const loginResultSchema = z.union([
  z.object({ mfaRequired: z.literal(true), mfaToken: z.string() }),
  z.object({
    expiresAt: z.string(),
    expiresIn: z.number(),
    user: userSchema,
  }),
])

export const sessionSchema = z.object({
  expiresAt: z.string(),
  expiresIn: z.number(),
  user: userSchema,
})

/** Wynik linku z e-maila: potwierdzony adres albo zmieniony e-mail. */
export interface EmailConfirmation {
  kind: EmailConfirmationKind.Verified | EmailConfirmationKind.Changed
}

/** Czy logowanie przez Google jest włączone. */
export interface GoogleAvailability {
  google: boolean
}

/** Język i strefa czasowa nowego konta demo. */
export interface DemoInput {
  locale: Locale
  timezone?: string
}
