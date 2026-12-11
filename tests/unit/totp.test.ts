import { describe, expect, it } from 'vitest'
import { activeSessions } from '../../src/features/auth/data/sessions.server'
import {
  base32Decode,
  base32Encode,
  decryptSecret,
  encryptSecret,
  hashRecoveryCode,
  newRecoveryCodes,
  totpAt,
  verifyTotp,
} from '../../src/features/auth/data/totp.server'

// Wektor testowy z RFC 6238 (SHA-1): sekret "12345678901234567890".
const SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'

describe('TOTP', () => {
  it('Should match the RFC 6238 test vectors', () => {
    expect(base32Decode({ text: SECRET }).toString()).toBe(
      '12345678901234567890',
    )
    expect(base32Encode({ bytes: Buffer.from('12345678901234567890') })).toBe(
      SECRET,
    )
    expect(totpAt({ secret: SECRET, step: Math.floor(59 / 30) })).toBe('287082')
    expect(totpAt({ secret: SECRET, step: Math.floor(1111111109 / 30) })).toBe(
      '081804',
    )
    expect(totpAt({ secret: SECRET, step: Math.floor(1234567890 / 30) })).toBe(
      '005924',
    )
  })

  it('Should accept one step of clock drift and never the same step twice', () => {
    const now = 1234567890_000
    const step = Math.floor(now / 30_000)

    expect(
      verifyTotp({
        secret: SECRET,
        code: totpAt({ secret: SECRET, step: step - 1 }),
        lastStep: null,
        now,
      }),
    ).toBe(step - 1)
    expect(
      verifyTotp({
        secret: SECRET,
        code: totpAt({ secret: SECRET, step: step + 2 }),
        lastStep: null,
        now,
      }),
    ).toBeNull()
    expect(
      verifyTotp({
        secret: SECRET,
        code: totpAt({ secret: SECRET, step }),
        lastStep: step,
        now,
      }),
    ).toBeNull()
    expect(
      verifyTotp({ secret: SECRET, code: '12 34', lastStep: null, now }),
    ).toBeNull()
  })

  it('Should make ten distinct backup codes that hash the same with or without the dash', () => {
    const codes = newRecoveryCodes()

    expect(new Set(codes).size).toBe(10)
    expect(codes[0]).toMatch(/^[a-f0-9]{5}-[a-f0-9]{5}$/)
    expect(hashRecoveryCode(codes[0]!)).toBe(
      hashRecoveryCode(codes[0]!.replace('-', '').toUpperCase()),
    )
  })
})

interface RowDates {
  revokedAt: Date | null
  expiresAt: Date
}

describe('active sessions', () => {
  interface AtProps {
    isoDate: string
  }

  const at = (props: AtProps) => {
    const { isoDate } = props

    return new Date(isoDate)
  }

  interface RowProps {
    familyId: string
    created: string
    over?: Partial<RowDates>
  }

  const row = (props: RowProps) => {
    const { familyId, created, over = {} } = props

    const userAgent = `UA ${familyId}`
    const createdAt = at({ isoDate: created })
    const expiresAt = at({ isoDate: '2030-01-01T00:00:00Z' })

    return {
      familyId,
      userAgent,
      ip: '1.2.3.4',
      createdAt,
      revokedAt: null,
      expiresAt,
      ...over,
    }
  }

  it('Should show one entry per sign-in, current device first', () => {
    const now = at({ isoDate: '2026-11-25T12:00:00Z' })
    const list = activeSessions({
      rows: [
        // Laptop: zalogowany 20.11, odświeżany (stary token unieważniony przy rotacji).
        row({
          familyId: 'laptop',
          created: '2026-11-20T08:00:00Z',
          over: {
            revokedAt: at({ isoDate: '2026-11-25T09:00:00Z' }),
          },
        }),
        row({ familyId: 'laptop', created: '2026-11-25T09:00:00Z' }),
        row({ familyId: 'phone', created: '2026-11-24T08:00:00Z' }),
        // Wylogowany i przeterminowany: nie pokazujemy.
        row({
          familyId: 'old',
          created: '2026-11-01T08:00:00Z',
          over: {
            revokedAt: at({ isoDate: '2026-11-02T08:00:00Z' }),
          },
        }),
        row({
          familyId: 'expired',
          created: '2026-10-01T08:00:00Z',
          over: {
            expiresAt: at({ isoDate: '2026-10-31T08:00:00Z' }),
          },
        }),
      ],
      currentFamily: 'phone',
      now,
    })

    expect(
      list.map((activeSession) => [
        activeSession.id,
        activeSession.current,
        activeSession.startedAt.slice(0, 10),
      ]),
    ).toEqual([
      ['phone', true, '2026-11-24'],
      ['laptop', false, '2026-11-20'],
    ])
    expect(list[1]!.lastActiveAt).toBe('2026-11-25T09:00:00.000Z')
  })
})

describe('TOTP secret encryption', () => {
  it('Should decrypt what it encrypted, with a fresh IV each time', () => {
    const first = encryptSecret({ secret: SECRET })

    expect(decryptSecret({ stored: first })).toBe(SECRET)
    expect(encryptSecret({ secret: SECRET })).not.toBe(first)
  })

  it('Should reject a stored secret with a tampered or shortened auth tag', () => {
    const [initializationVector, tag, data] = encryptSecret({
      secret: SECRET,
    }).split('.')
    const short = Buffer.from(tag!, 'base64url').subarray(0, 4)
    const flipped = Buffer.from(tag!, 'base64url')

    flipped[0] = flipped[0]! ^ 1
    expect(() =>
      decryptSecret({
        stored: [initializationVector, short.toString('base64url'), data].join(
          '.',
        ),
      }),
    ).toThrow()
    expect(() =>
      decryptSecret({
        stored: [
          initializationVector,
          flipped.toString('base64url'),
          data,
        ].join('.'),
      }),
    ).toThrow()
  })
})
