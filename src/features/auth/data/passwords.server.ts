import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto'
import type { ScryptOptions } from 'node:crypto'

/**
 * Hasła: scrypt z wbudowanego modułu crypto (bez natywnych zależności).
 * Parametry wg OWASP Password Storage Cheat Sheet: N=2^15, r=8, p=3 (ok. 32 MB pamięci na próbę).
 * Format: scrypt$N$r$p$sól$hash (base64url) — parametry można później podnieść bez migracji.
 */
const SCRYPT_COST = 2 ** 15
const SCRYPT_BLOCK_SIZE = 8
const SCRYPT_PARALLELIZATION = 3
const KEY_LENGTH = 32

interface ScryptProps {
  password: string
  salt: Buffer
  options: ScryptOptions
}

function scrypt(props: ScryptProps) {
  const { password, salt, options } = props

  return new Promise<Buffer>((resolve, reject) => {
    scryptCb(
      password.normalize('NFKC'),
      salt,
      KEY_LENGTH,
      options,
      (error, key) => {
        if (error) {
          reject(error)

          return
        }

        resolve(key)
      },
    )
  })
}

interface MaxmemProps {
  cost: number
  blockSize: number
}

const maxmem = (props: MaxmemProps) => {
  const { cost, blockSize } = props

  return 256 * cost * blockSize
}

export interface HashPasswordProps {
  password: string
}

export async function hashPassword(props: HashPasswordProps): Promise<string> {
  const { password } = props

  const salt = randomBytes(16)
  const key = await scrypt({
    password,
    salt,
    options: {
      N: SCRYPT_COST,
      r: SCRYPT_BLOCK_SIZE,
      p: SCRYPT_PARALLELIZATION,
      maxmem: maxmem({ cost: SCRYPT_COST, blockSize: SCRYPT_BLOCK_SIZE }),
    },
  })

  return [
    'scrypt',
    SCRYPT_COST,
    SCRYPT_BLOCK_SIZE,
    SCRYPT_PARALLELIZATION,
    salt.toString('base64url'),
    key.toString('base64url'),
  ].join('$')
}

export interface VerifyPasswordProps {
  password: string
  stored: string
}

export async function verifyPassword(
  props: VerifyPasswordProps,
): Promise<boolean> {
  const { password, stored } = props

  const [algorithm, cost, blockSize, parallelization, salt, hash] =
    stored.split('$')
  const isMalformedHash = algorithm !== 'scrypt' || !salt || !hash
  if (isMalformedHash) {
    return false
  }

  const expected = Buffer.from(hash, 'base64url')
  const key = await scrypt({
    password,
    salt: Buffer.from(salt, 'base64url'),
    options: {
      N: Number(cost),
      r: Number(blockSize),
      p: Number(parallelization),
      maxmem: maxmem({ cost: Number(cost), blockSize: Number(blockSize) }),
    },
  })

  return key.length === expected.length && timingSafeEqual(key, expected)
}

/** Hash do porównań, gdy konto nie istnieje: odpowiedź trwa tyle samo (brak wycieku, które loginy istnieją). */
let dummy: Promise<string> | null = null

export interface BurnPasswordCheckProps {
  password: string
}

export async function burnPasswordCheck(props: BurnPasswordCheckProps) {
  const { password } = props

  dummy ??= hashPassword({ password: 'not-a-real-password-0' })
  await verifyPassword({ password, stored: await dummy })
}
