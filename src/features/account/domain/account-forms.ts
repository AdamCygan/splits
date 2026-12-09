import { z } from '#/lib/zod'
import { LIMITS } from '#/features/task-types/domain/rules'

/** Kod usunięcia konta z e-maila: dokładnie 6 cyfr (spacje przy wklejaniu pomijamy). */
export const DELETE_CODE_LENGTH = 6

export interface NormalizeDeleteCodeProps {
  raw: string
}

export const normalizeDeleteCode = ({ raw }: NormalizeDeleteCodeProps) =>
  raw.replace(/\D/g, '').slice(0, DELETE_CODE_LENGTH)

export interface IsDeleteCodeProps {
  code: string
}

export const isDeleteCode = ({ code }: IsDeleteCodeProps) =>
  new RegExp(`^\\d{${DELETE_CODE_LENGTH}}$`).test(code)

export interface IsDisplayNameProps {
  name: string
}

export const isDisplayName = ({ name }: IsDisplayNameProps) =>
  name.trim().length > 0 && name.length <= LIMITS.displayName

export interface IsEmailProps {
  email: string
}

export const isEmail = ({ email }: IsEmailProps) =>
  z.email().safeParse(email.trim()).success

export interface EmailChangeDraft {
  email: string
  password: string
  code: string
}

export const EMPTY_EMAIL_CHANGE: EmailChangeDraft = {
  email: '',
  password: '',
  code: '',
}

export interface EmailChangeInputProps {
  draft: EmailChangeDraft
}

/** Dane do API: e-mail bez spacji, puste hasło i kod jako null (konto może ich nie mieć). */
export const emailChangeInput = ({ draft }: EmailChangeInputProps) => ({
  email: draft.email.trim(),
  password: draft.password || null,
  code: draft.code.trim() || null,
})
