import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { and, eq, gt, isNull, ne } from 'drizzle-orm'
import { SignJWT, jwtVerify } from 'jose'
import type { Tx } from '#/server/db/client'
import { refreshTokens } from '#/server/db/schema'
import { serverEnv } from '#/server/env'

export const ACCESS_TOKEN_MINUTES = 15
export const REFRESH_TOKEN_DAYS = 30
export const REFRESH_COOKIE = 'refresh_token'
export const REFRESH_COOKIE_PATH = '/api/v1/auth'
/**
 * Access token żyje tylko w ciasteczku httpOnly (wzorzec BFF): JavaScript strony ani zakładka
 * Network go nie widzą, a przeglądarka dokleja go sama do żądań pod /api/v1.
 */
export const ACCESS_COOKIE = 'access_token'
export const ACCESS_COOKIE_PATH = '/api/v1'
/**
 * Okno tolerancji: token wymieniony przed chwilą wciąż działa (dwie karty odświeżające naraz,
 * odpowiedź zgubiona przez przerwane połączenie). Dopiero starszy jest traktowany jak kradzież.
 */
export const REFRESH_REUSE_GRACE_MS = 30_000

const secret = new TextEncoder().encode(serverEnv.jwtSecret)
const ISSUER = 'timeblame'
const AUDIENCE = 'timeblame-web'

export interface SignAccessTokenProps {
  userId: string
  sessionId: string
}

/**
 * Access token z identyfikatorem sesji (rodziny refresh tokenów) w `sid`: dzięki temu
 * trasy konta wiedzą, które urządzenie jest bieżące, bez dostępu do refresh tokenu.
 */
export async function signAccessToken(props: SignAccessTokenProps) {
  const { userId, sessionId } = props

  const expiresAt = new Date(Date.now() + ACCESS_TOKEN_MINUTES * 60_000)
  const token = await new SignJWT({ sid: sessionId })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(expiresAt)
    .sign(secret)

  return { token, expiresAt }
}

export interface AccessClaims {
  userId: string
  /** Rodzina refresh tokenów, z której wydano token (bieżące urządzenie). */
  sessionId: string | null
}

export interface VerifyAccessTokenProps {
  token: string
}

/** Użytkownik i sesja z ważnego access tokenu albo null. */
export async function verifyAccessToken(
  props: VerifyAccessTokenProps,
): Promise<AccessClaims | null> {
  const { token } = props

  try {
    const { payload } = await jwtVerify(token, secret, {
      issuer: ISSUER,
      audience: AUDIENCE,
      algorithms: ['HS256'],
    })
    const { sub: userId, sid: sessionId } = payload
    const hasUser = typeof userId === 'string'
    if (!hasUser) {
      return null
    }

    const isSessionIdString = typeof sessionId === 'string'

    const sessionIdValue = isSessionIdString ? sessionId : null

    return {
      userId,
      sessionId: sessionIdValue,
    }
  } catch {
    return null
  }
}

export interface Sha256Props {
  value: string
}

export const sha = (props: Sha256Props) => {
  const { value } = props

  return createHash('sha256').update(value).digest('hex')
}

export const randomToken = () => randomBytes(32).toString('base64url')

/** Skąd przyszło logowanie (lista sesji w ustawieniach). */
export interface ClientMeta {
  userAgent: string | null
  ip: string | null
}

export interface IssueRefreshTokenProps {
  transaction: Tx
  userId: string
  meta: ClientMeta
  familyId?: string
}

export async function issueRefreshToken(props: IssueRefreshTokenProps) {
  const { transaction, userId, meta, familyId = randomUUID() } = props

  const token = randomToken()

  await transaction.insert(refreshTokens).values({
    userId,
    familyId,
    tokenHash: sha({ value: token }),
    expiresAt: new Date(Date.now() + REFRESH_TOKEN_DAYS * 86_400_000),
    userAgent: meta.userAgent?.slice(0, 300) ?? null,
    ip: meta.ip,
  })

  return token
}

export interface RotatedSession {
  ok: true
  userId: string
  familyId: string
  token: string
}

export interface RotationFailed {
  ok: false
}

export type RotateResult = RotatedSession | RotationFailed

export interface RotateRefreshTokenProps {
  transaction: Tx
  token: string
  meta: ClientMeta
}

/**
 * Rotacja: stary token zostaje unieważniony, a w jego miejsce powstaje nowy z tej samej rodziny.
 * Użycie już unieważnionego tokenu = ktoś go skopiował, więc unieważniamy całą rodzinę.
 */
export async function rotateRefreshToken(
  props: RotateRefreshTokenProps,
): Promise<RotateResult> {
  const { transaction, token, meta } = props

  const [row] = await transaction
    .select()
    .from(refreshTokens)
    .where(eq(refreshTokens.tokenHash, sha({ value: token })))
    .for('update')
  if (!row) {
    return { ok: false }
  }

  if (row.revokedAt) {
    // Tolerancja tylko dla zwykłej rotacji: następca w tej rodzinie wciąż jest aktywny.
    // Po wylogowaniu albo resecie hasła cała rodzina jest unieważniona, więc nic nie przejdzie.
    const [successor] = await transaction
      .select({ id: refreshTokens.id })
      .from(refreshTokens)
      .where(
        and(
          eq(refreshTokens.familyId, row.familyId),
          isNull(refreshTokens.revokedAt),
          gt(refreshTokens.expiresAt, new Date()),
        ),
      )
      .limit(1)
    const isWithinGrace =
      successor &&
      Date.now() - row.revokedAt.getTime() <= REFRESH_REUSE_GRACE_MS
    if (isWithinGrace) {
      const next = await issueRefreshToken({
        transaction,
        userId: row.userId,
        meta,
        familyId: row.familyId,
      })

      return {
        ok: true,
        userId: row.userId,
        familyId: row.familyId,
        token: next,
      }
    }

    await revokeFamily({ transaction, familyId: row.familyId })

    return { ok: false }
  }

  const isExpired = row.expiresAt.getTime() < Date.now()
  if (isExpired) {
    return { ok: false }
  }

  await transaction
    .update(refreshTokens)
    .set({ revokedAt: new Date() })
    .where(eq(refreshTokens.id, row.id))
  const next = await issueRefreshToken({
    transaction,
    userId: row.userId,
    meta,
    familyId: row.familyId,
  })

  return { ok: true, userId: row.userId, familyId: row.familyId, token: next }
}

export interface RevokeFamilyProps {
  transaction: Tx
  familyId: string
}

export async function revokeFamily(props: RevokeFamilyProps) {
  const { transaction, familyId } = props

  await transaction
    .update(refreshTokens)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(refreshTokens.familyId, familyId),
        isNull(refreshTokens.revokedAt),
      ),
    )
}

export interface RevokeTokenProps {
  transaction: Tx
  token: string
}

export async function revokeToken(props: RevokeTokenProps) {
  const { transaction, token } = props

  const [row] = await transaction
    .select({ familyId: refreshTokens.familyId })
    .from(refreshTokens)
    .where(eq(refreshTokens.tokenHash, sha({ value: token })))
  if (row) {
    await revokeFamily({ transaction, familyId: row.familyId })
  }
}

export interface RevokeOtherSessionsProps {
  transaction: Tx
  userId: string
  keepFamily: string | null
}

/** Po zmianie hasła: wylogowanie ze wszystkich innych urządzeń (zostaje bieżąca sesja). */
export async function revokeOtherSessions(props: RevokeOtherSessionsProps) {
  const { transaction, userId, keepFamily } = props

  const keepFamilyFilter = keepFamily
    ? ne(refreshTokens.familyId, keepFamily)
    : undefined

  await transaction
    .update(refreshTokens)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(refreshTokens.userId, userId),
        isNull(refreshTokens.revokedAt),
        keepFamilyFilter,
      ),
    )
}

const MFA_AUDIENCE = 'timeblame-mfa'

export interface SignMfaTokenProps {
  userId: string
}

/**
 * Bilet drugiego kroku logowania (5 min): hasło albo Google już przeszło, brakuje kodu 2FA.
 * Nie daje dostępu do API (inny `aud` niż access token).
 */
export async function signMfaToken(props: SignMfaTokenProps) {
  const { userId } = props

  return new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setIssuer(ISSUER)
    .setAudience(MFA_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(secret)
}

export interface VerifyMfaTokenProps {
  token: string
}

export async function verifyMfaToken(
  props: VerifyMfaTokenProps,
): Promise<string | null> {
  const { token } = props

  try {
    const { payload } = await jwtVerify(token, secret, {
      issuer: ISSUER,
      audience: MFA_AUDIENCE,
      algorithms: ['HS256'],
    })

    const subject = payload.sub
    const isSubString = typeof subject === 'string'

    const userId = isSubString ? subject : null

    return userId
  } catch {
    return null
  }
}

export interface RevokeAllSessionsProps {
  transaction: Tx
  userId: string
}

/** Unieważnia wszystkie sesje użytkownika (wszystkie rodziny refresh tokenów). */
export async function revokeAllSessions(props: RevokeAllSessionsProps) {
  const { transaction, userId } = props

  await transaction
    .update(refreshTokens)
    .set({ revokedAt: new Date() })
    .where(
      and(eq(refreshTokens.userId, userId), isNull(refreshTokens.revokedAt)),
    )
}
