import { z } from '#/lib/zod'
import { LIMITS } from '#/features/task-types/domain/rules'

/** Kod usunięcia konta z e-maila: dokładnie 6 cyfr (spacje przy wklejaniu pomijamy). */
export const DELETE_CODE_LENGTH = 6

export interface NormalizeDeleteCodeProps {
  raw: string
}

export const normalizeDeleteCode = (props: NormalizeDeleteCodeProps) => {
  const { raw } = props

  return raw.replace(/\D/g, '').slice(0, DELETE_CODE_LENGTH)
}

export interface IsDeleteCodeProps {
  code: string
}

export const isDeleteCode = (props: IsDeleteCodeProps) => {
  const { code } = props

  return new RegExp(`^\\d{${DELETE_CODE_LENGTH}}$`).test(code)
}

export interface IsDisplayNameProps {
  name: string
}

export const isDisplayName = (props: IsDisplayNameProps) => {
  const { name } = props

  return name.trim().length > 0 && name.length <= LIMITS.displayName
}

export interface IsEmailProps {
  email: string
}

export const isEmail = (props: IsEmailProps) => {
  const { email } = props

  return z.email().safeParse(email.trim()).success
}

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
export const emailChangeInput = (props: EmailChangeInputProps) => {
  const { draft } = props

  const email = draft.email.trim()
  const password = draft.password || null
  const code = draft.code.trim() || null

  return {
    email,
    password,
    code,
  }
}
