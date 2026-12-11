import { api } from '#/server/app'
import { sql } from 'drizzle-orm'
import { database } from '#/server/db/client'
import { users } from '#/server/db/schema'
import { outbox } from '#/server/email'
import { Role, withRole } from '../../src/shared/domain/roles'
import { PlanCode } from '../../src/features/auth/data/dto'
import { Locale } from '../../src/i18n/config'

export interface ApiResponse<TBody> {
  status: number
  body: TBody
  headers: Headers
}

/**
 * Klient testowy: woła aplikację Hono bez serwera HTTP i pamięta ciasteczka jak przeglądarka,
 * łącznie z atrybutem Path (ciasteczko z /api/v1/auth nie idzie do /api/v1/account).
 * Sesja to wyłącznie ciasteczka: API nie przyjmuje tokenu w nagłówku Authorization (BFF).
 */
export function client() {
  const cookies = new Map<string, string>()
  /** Path z Set-Cookie; ciasteczka ustawione ręcznie w teście idą wszędzie. */
  const cookiePaths = new Map<string, string>()

  async function call<T = unknown>(
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ): Promise<ApiResponse<T>> {
    // __raw: ciało wysyłane dosłownie (np. podpisany webhook Stripe).
    const { __raw: raw, ...extra } = headers

    headers = extra
    const requestPath = `/api/v1${path}`
    const sent = [...cookies].filter(([name]) =>
      requestPath.startsWith(cookiePaths.get(name) ?? '/'),
    )
    // Bajty (np. zrzut ekranu) idą dosłownie, wszystko inne jako JSON.
    const isBinary = body instanceof Uint8Array
    const noBody = body === undefined

    const contentType = isBinary
      ? 'application/octet-stream'
      : 'application/json'

    const optionalContentType: Record<string, string> = noBody
      ? {}
      : {
          'Content-Type': contentType,
        }
    const optionalCookie: Record<string, string> = sent.length
      ? {
          Cookie: sent.map(([key, value]) => `${key}=${value}`).join('; '),
        }
      : {}
    const requestBody = isBinary
      ? (body as Uint8Array<ArrayBuffer>)
      : noBody
        ? undefined
        : JSON.stringify(body)

    const response = await api.request(`http://localhost:3000${requestPath}`, {
      method,
      headers: {
        ...optionalContentType,
        ...optionalCookie,
        Origin: 'http://localhost:3000',
        ...headers,
      },
      body: raw ?? requestBody,
    })

    for (const line of response.headers.getSetCookie()) {
      const [pair] = line.split(';')
      const [name, ...rest] = pair!.split('=')
      const value = rest.join('=')
      const isCleared =
        /Max-Age=0|Expires=Thu, 01 Jan 1970/i.test(line) || value === ''
      const cookiePath = /;\s*Path=([^;]+)/i.exec(line)?.[1] ?? '/'
      if (isCleared) {
        cookies.delete(name!)
      } else {
        cookies.set(name!, value)
        cookiePaths.set(name!, cookiePath)
      }
    }

    const isJson = (response.headers.get('content-type') ?? '').includes('json')
    const isImage = (response.headers.get('content-type') ?? '').startsWith(
      'image/',
    )
    if (isImage) {
      const bodyValue = new Uint8Array(await response.arrayBuffer()) as T

      return {
        status: response.status,
        body: bodyValue,
        headers: response.headers,
      }
    }

    const text = await response.text()
    const hasTextAndIsJson = text && isJson

    const parsedBody = hasTextAndIsJson ? JSON.parse(text) : text || undefined

    const parsed = parsedBody as T

    return { status: response.status, body: parsed, headers: response.headers }
  }

  const get = <T = unknown>(path: string) => call<T>('GET', path)
  const post = <T = unknown>(
    path: string,
    body?: unknown,
    headers?: Record<string, string>,
  ) => call<T>('POST', path, body, headers)
  const put = <T = unknown>(path: string, body?: unknown) =>
    call<T>('PUT', path, body)
  const del = <T = unknown>(path: string, body?: unknown) =>
    call<T>('DELETE', path, body)
  const patch = <T = unknown>(path: string, body?: unknown) =>
    call<T>('PATCH', path, body)

  return {
    call,
    get,
    post,
    put,
    del,
    patch,
    cookies,
  }
}

export type ApiClient = ReturnType<typeof client>

let count = 0

export interface RegisteredOptions {
  locale?: Locale
  verify?: boolean
  /** Konto Pro (bez limitów planu Free), gdy test sprawdza coś innego niż limity. */
  pro?: boolean
}

export async function registered(props: RegisteredOptions = {}) {
  const { locale = Locale.En, verify = true, pro = false } = props

  const apiClient = client()
  const id = `${Date.now().toString(36)}${count++}`
  const response = await apiClient.post('/auth/register', {
    username: `user${id}`,
    email: `user${id}@example.com`,
    password: 'correct horse 42',
    locale,
    timezone: 'Europe/Warsaw',
  })
  const isNotCreated = response.status !== 201
  if (isNotCreated) {
    throw new Error(`register failed ${response.status}`)
  }

  // Jak prawdziwy użytkownik: link z e-maila potwierdza adres (zakupy tego wymagają).
  if (verify) {
    await apiClient.post('/auth/email/confirm', {
      token: lastToken({ to: `user${id}@example.com` }),
    })
  }

  if (pro) {
    await database
      .update(users)
      .set({ plan: PlanCode.Pro })
      .where(sql`lower(${users.email}) = ${`user${id}@example.com`}`)
  }

  const username = `user${id}`
  const email = `user${id}@example.com`

  return { apiClient, username, email }
}

/** Konto z rolą administratora (zarejestrowane i potwierdzone jak każde inne). */
export async function registeredAdmin() {
  const account = await registered()

  await database
    .update(users)
    .set({
      roles: withRole({ roles: Role.Client, role: Role.Admin, enabled: true }),
    })
    .where(sql`lower(${users.email}) = ${account.email}`)

  return account
}

export interface LastTokenProps {
  to: string
}

/** Token z ostatniego linku wysłanego na adres (z lokalnej skrzynki e-maili). */
export function lastToken(props: LastTokenProps): string {
  const { to } = props

  const mail = [...outbox].reverse().find((email) => {
    const isTokenEmail = email.to === to && /token=/.test(email.text)

    return isTokenEmail
  })
  if (!mail) {
    throw new Error(`no email with a link for ${to}`)
  }

  return /token=([\w-]+)/.exec(mail.text)![1]!
}

export interface LastDeleteCodeProps {
  to: string
}

/** Kod usunięcia konta z ostatniego e-maila na adres (6 cyfr w osobnej linii). */
export function lastDeleteCode(props: LastDeleteCodeProps): string {
  const { to } = props

  const mail = [...outbox].reverse().find((email) => {
    const isDeleteCodeEmail = email.to === to && /delete/i.test(email.subject)

    return isDeleteCodeEmail
  })
  const code = mail && /^(\d{6})$/m.exec(mail.text)?.[1]
  if (!code) {
    throw new Error(`no delete code for ${to}`)
  }

  return code
}

export interface OtherCodeProps {
  code: string
}

/** Inny poprawny kod niż podany (do sprawdzania odrzucenia złego kodu). */
export const otherCode = (props: OtherCodeProps) => {
  const { code } = props

  return String((Number(code) + 1) % 1_000_000).padStart(6, '0')
}

export async function sample() {
  const apiClient = client()
  const response = await apiClient.post('/test/sample-account', {
    timezone: 'Europe/Warsaw',
  })
  const isNotCreated = response.status !== 201
  if (isNotCreated) {
    throw new Error(`sample failed ${response.status}`)
  }

  return apiClient
}

export { inSequence, numbered } from '../support/sequence'
