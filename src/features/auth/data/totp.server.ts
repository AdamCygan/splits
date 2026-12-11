import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto'
import { serverEnv } from '#/server/env'

/**
 * Dwuetapowe logowanie (2FA) kodami TOTP z aplikacji (RFC 6238: SHA-1, 6 cyfr, 30 s),
 * bez zewnętrznych bibliotek. Sekret leży w bazie zaszyfrowany AES-256-GCM.
 */
const STEP_SECONDS = 30
const DIGITS = 6
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

export interface Base32EncodeProps {
  bytes: Buffer
}

export function base32Encode(props: Base32EncodeProps): string {
  const { bytes } = props

  let bits = 0
  let value = 0
  let out = ''

  for (const byte of bytes) {
    value = (value << 8) | byte
    bits += 8

    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }

  const hasRemainingBits = bits > 0
  if (hasRemainingBits) {
    out += ALPHABET[(value << (5 - bits)) & 31]
  }

  return out
}

export interface Base32DecodeProps {
  text: string
}

export function base32Decode(props: Base32DecodeProps): Buffer {
  const { text } = props

  const clean = text.replace(/[\s=-]/g, '').toUpperCase()
  let bits = 0
  let value = 0
  const out: Array<number> = []

  for (const char of clean) {
    const index = ALPHABET.indexOf(char)
    const isUnknownCharacter = index === -1
    if (isUnknownCharacter) {
      throw new Error('invalid base32')
    }

    value = (value << 5) | index
    bits += 5
    const hasFullByte = bits >= 8
    if (hasFullByte) {
      out.push((value >>> (bits - 8)) & 255)
      bits -= 8
    }
  }

  return Buffer.from(out)
}

/** Nowy sekret: 20 losowych bajtów (160 bitów, jak zaleca RFC 4226). */
export const newTotpSecret = () => base32Encode({ bytes: randomBytes(20) })

export interface TotpAtProps {
  secret: string
  step: number
}

export function totpAt(props: TotpAtProps): string {
  const { secret, step } = props

  const counter = Buffer.alloc(8)

  counter.writeBigUInt64BE(BigInt(step))
  const hmac = createHmac('sha1', base32Decode({ text: secret }))
    .update(counter)
    .digest()
  const offset = hmac[hmac.length - 1]! & 15
  const code = (hmac.readUInt32BE(offset) & 0x7fffffff) % 10 ** DIGITS

  return String(code).padStart(DIGITS, '0')
}

export interface CurrentStepProps {
  now?: number
}

export const currentStep = (props: CurrentStepProps = {}) => {
  const { now = Date.now() } = props

  return Math.floor(now / 1000 / STEP_SECONDS)
}

export interface VerifyTotpProps {
  secret: string
  code: string
  lastStep: number | null
  now?: number
}

/**
 * Sprawdza kod z tolerancją ±1 krok (zegar telefonu się spieszy albo spóźnia).
 * Zwraca krok, na którym kod pasuje, albo null. `lastStep` blokuje ponowne użycie kodu.
 */
export function verifyTotp(props: VerifyTotpProps): number | null {
  const { secret, code, lastStep, now = Date.now() } = props

  const clean = code.replace(/\s/g, '')
  const isMalformedCode = !/^\d{6}$/.test(clean)
  if (isMalformedCode) {
    return null
  }

  const step = currentStep({ now })

  for (const candidate of [step - 1, step, step + 1]) {
    const isReusedStep = lastStep !== null && candidate <= lastStep
    if (isReusedStep) {
      continue
    }

    const expected = Buffer.from(totpAt({ secret, step: candidate }))
    const isMatch = timingSafeEqual(expected, Buffer.from(clean))
    if (isMatch) {
      return candidate
    }
  }

  return null
}

export interface OtpauthUrlProps {
  secret: string
  account: string
}

export function otpauthUrl(props: OtpauthUrlProps) {
  const { secret, account } = props

  const label = encodeURIComponent(`Timeblame:${account}`)

  return `otpauth://totp/${label}?secret=${secret}&issuer=Timeblame&algorithm=SHA1&digits=${DIGITS}&period=${STEP_SECONDS}`
}

/** GCM z pełnym, 16-bajtowym tagiem: krótszy tag z bazy nie przejdzie deszyfrowania. */
const GCM_TAG_LENGTH = 16

const key = () =>
  createHash('sha256').update(`totp:${serverEnv.jwtSecret}`).digest()

export interface EncryptSecretProps {
  secret: string
}

export function encryptSecret(props: EncryptSecretProps): string {
  const { secret } = props

  const initializationVector = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key(), initializationVector, {
    authTagLength: GCM_TAG_LENGTH,
  })
  const data = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()])

  return [initializationVector, cipher.getAuthTag(), data]
    .map((nonSharedBuffer) => nonSharedBuffer.toString('base64url'))
    .join('.')
}

export interface DecryptSecretProps {
  stored: string
}

export function decryptSecret(props: DecryptSecretProps): string {
  const { stored } = props

  const [initializationVector, tag, data] = stored
    .split('.')
    .map((part) => Buffer.from(part, 'base64url'))
  const decipher = createDecipheriv(
    'aes-256-gcm',
    key(),
    initializationVector!,
    {
      authTagLength: GCM_TAG_LENGTH,
    },
  )

  decipher.setAuthTag(tag!)

  return Buffer.concat([decipher.update(data!), decipher.final()]).toString(
    'utf8',
  )
}

/** 10 kodów zapasowych w formacie xxxx-xxxx (do wpisania zamiast kodu z aplikacji). */
export function newRecoveryCodes(): Array<string> {
  return Array.from({ length: 10 }, () => {
    const raw = randomBytes(5).toString('hex')

    return `${raw.slice(0, 5)}-${raw.slice(5)}`
  })
}

export const hashRecoveryCode = (code: string) =>
  createHash('sha256')
    .update(
      code
        .trim()
        .toLowerCase()
        .replace(/[^a-f0-9]/g, ''),
    )
    .digest('hex')
