import type { z } from '#/lib/zod'
import { apiRequest, HttpMethod } from '#/lib/api-client'
import type { ApiFailure } from '#/lib/api-client'
import type { Result } from '#/lib/result'
import { ApplyPreference } from '#/shared/domain/apply'
import type { ApplyTo } from '#/shared/domain/apply'

/** Wynik wywołania API: wartość albo opis błędu (bez wyjątków). */
export type R<T> = Promise<Result<ApiFailure, T>>

/** API aplikacji (src/server, Hono pod /api/v1), ten sam adres co frontend. */
export const base = '/api/v1'

export interface GetProps<T> {
  path: string
  schema: z.ZodType<T>
}

export const get = <T>(props: GetProps<T>) => {
  const { path, schema } = props

  return apiRequest({ path: `${base}${path}`, options: { schema } })
}

export interface SendProps<T> {
  method:
    HttpMethod.POST | HttpMethod.PUT | HttpMethod.PATCH | HttpMethod.DELETE
  path: string
  schema: z.ZodType<T>
  body?: unknown
}

export const send = <T>(props: SendProps<T>) => {
  const { method, path, schema, body } = props

  return apiRequest({
    path: `${base}${path}`,
    options: { method, schema, body },
  })
}

export interface QueryStringProps {
  params: Record<string, string | number | undefined>
}

/** Parametry zapytania bez pustych wartości („?a=1&b=x” albo pusty tekst). */
export const queryString = (props: QueryStringProps) => {
  const { params } = props

  const query = new URLSearchParams()

  for (const [key, value] of Object.entries(params)) {
    const hasValue = value !== undefined && value !== ''
    if (hasValue) {
      query.set(key, String(value))
    }
  }

  const text = query.toString()

  const suffix = text ? `?${text}` : ''

  return suffix
}

export interface ArchiveProps<T> {
  resource: string
  id: string
  archived: boolean
  schema: z.ZodType<T>
  apply?: ApplyTo
}

/** Archiwizacja i przywracanie zasobu (typy pracy, statusy, projekty). */
export const archive = <T>(props: ArchiveProps<T>) => {
  const { resource, id, archived, schema, apply } = props

  const archiveAction = archived ? 'archive' : 'restore'

  return send({
    method: HttpMethod.POST,
    path: withApply({
      path: `/${resource}/${id}/${archiveAction}`,
      apply,
    }),
    schema,
  })
}

export interface WithApplyProps {
  path: string
  apply?: ApplyTo
}

/** Adres z ?apply=all, gdy zmiana ma trafić do wszystkich przestrzeni. */
export const withApply = (props: WithApplyProps) => {
  const { path, apply = ApplyPreference.This } = props

  const isAllApply = apply === ApplyPreference.All
  const hasQuery = path.includes('?')

  const separator = hasQuery ? '&' : '?'

  const appliedPath = isAllApply ? `${path}${separator}apply=all` : path

  return appliedPath
}
