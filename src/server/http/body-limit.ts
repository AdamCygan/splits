import type { MiddlewareHandler } from 'hono'
import { ApiError } from './errors'
import { ErrorCode } from '#/shared/domain/error-code'
import { ErrorReason } from '#/shared/domain/error-reason'

/** Największe ciało żądania: notatka ma do 40 tys. znaków, więc 1 MB to duży zapas. */
export const MAX_BODY_BYTES = 1024 * 1024

const tooLarge = () =>
  new ApiError(ErrorReason.ValidationTooLarge, ErrorCode.PayloadTooLarge)

/**
 * Szybka odmowa po nagłówku Content-Length, zanim serwer zacznie czytać ciało.
 * Bez bodyLimit z Hono: ten odtwarza obiekt Request, czego Request serwera Nitro nie obsługuje.
 * Ciało bez Content-Length (chunked) ogranicza readBody przy czytaniu.
 */
export const limitBody: MiddlewareHandler = async (context, next) => {
  const length = Number(context.req.header('content-length') ?? 0)
  const isTooLarge = length > MAX_BODY_BYTES
  if (isTooLarge) {
    throw tooLarge()
  }

  await next()
}

export interface ReadBodyProps {
  request: Request
  maxBytes?: number
}

/** Czyta ciało jako tekst, przerywając po przekroczeniu limitu (bez wczytywania reszty). */
export async function readBody(props: ReadBodyProps): Promise<string> {
  const { request, maxBytes = MAX_BODY_BYTES } = props

  return Buffer.from(await readBytes({ request, maxBytes })).toString('utf8')
}

export interface ReadBytesProps {
  request: Request
  maxBytes?: number
}

/** Czyta ciało jako bajty (np. zrzut ekranu), z tym samym limitem. */
export async function readBytes(props: ReadBytesProps): Promise<Uint8Array> {
  const { request, maxBytes = MAX_BODY_BYTES } = props

  if (!request.body) {
    return new Uint8Array()
  }

  const reader = request.body.getReader()
  const chunks: Array<Uint8Array> = []
  let size = 0

  for (;;) {
    const { done, value } = await reader.read()
    if (done) {
      break
    }

    size += value.byteLength
    const isTooLarge = size > maxBytes
    if (isTooLarge) {
      await reader.cancel()
      throw tooLarge()
    }

    chunks.push(value)
  }

  return new Uint8Array(Buffer.concat(chunks))
}
