import { readBody } from './body-limit'
import { invalid } from './errors'
import {
  HEX_COLOR_RE,
  LIMITS,
  TIME_RE,
} from '#/features/task-types/domain/rules'
import { isValidDate } from '#/shared/domain/dates'
import type { Context } from 'hono'
import { z } from 'zod'
import { Locale } from '#/i18n/config'
import { FieldRequirement } from '#/features/task-types/domain/work-types'

export interface TrimmedProps {
  min: number
  max: number
}

/**
 * Walidacja kształtu danych wejściowych API. Reguły biznesowe (np. kolejność godzin,
 * wymagane pola zależne od typu pracy) sprawdzają potem te same funkcje co formularze (src/domain).
 */
export const trimmed = (props: TrimmedProps) => {
  const { min, max } = props

  return z.string().trim().min(min).max(max)
}

export const uuid = z.uuid()

export const color = z.string().regex(HEX_COLOR_RE)

export const day = z.string().refine((value) => isValidDate({ value }))

export const time = z.string().regex(TIME_RE)

export const requirement = z.enum(FieldRequirement)

export const storyPoints = z.number().positive().max(100)

export const locale = z.enum(Locale)

export const timezone = z
  .string()
  .max(64)
  .refine((timeZone) => {
    try {
      new Intl.DateTimeFormat('en', { timeZone })

      return true
    } catch {
      return false
    }
  })

export const password = z
  .string()
  .min(LIMITS.passwordMin)
  .max(LIMITS.passwordMax)
  .regex(/\p{L}/u)
  .regex(/[0-9]/)

/** Hasło i/lub kod 2FA potwierdzające tożsamość przed zmianą wrażliwych ustawień. */
export const identity = {
  password: z.string().max(LIMITS.passwordMax).nullish(),
  code: z.string().max(20).nullish(),
}

export const idsInput = z.object({ ids: z.array(uuid).max(500) })

export const rangeQuery = z.object({ from: day, to: day })

export const dateQuery = z.object({ date: day })

export interface BodyProps<T extends z.ZodType> {
  context: Context
  schema: T
}

/** Ciało żądania JSON zwalidowane schematem; błąd = 400 z nazwą pierwszego złego pola. */
export async function body<T extends z.ZodType>(
  props: BodyProps<T>,
): Promise<z.infer<T>> {
  const { context, schema } = props

  const text = await readBody({ request: context.req.raw })

  return parse({ schema, raw: parseJson({ text }) })
}

interface ParseJsonProps {
  text: string
}

function parseJson(props: ParseJsonProps): unknown {
  const { text } = props

  try {
    return JSON.parse(text) as unknown
  } catch {
    return undefined
  }
}

export interface ParseProps<T extends z.ZodType> {
  schema: T
  raw: unknown
}

export function parse<T extends z.ZodType>(props: ParseProps<T>): z.infer<T> {
  const { schema, raw } = props

  const result = schema.safeParse(raw)
  if (!result.success) {
    const field = result.error.issues[0]?.path[0]

    const isFieldString = typeof field === 'string'

    const fieldName = isFieldString ? field : undefined

    throw invalid({ field: fieldName })
  }

  return result.data
}
