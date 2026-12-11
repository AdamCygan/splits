import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useMessages } from '#/i18n/context'
import { settingsMessages } from '#/i18n/messages/settings'
import { useDataMutation } from '#/shared/data/mutations'
import { accountApi } from '../data/client/api'
import type { IdentityInput } from '../data/dto'
import { sessionsQuery } from '../data/client/queries'
import type { TwoFactorSetup } from '#/features/account/data/dto'
import { accountKeys } from '#/features/account/data/client/query-keys'

export interface TwoFactorActionsOptions {
  /** Po wyłączeniu 2FA albo wygenerowaniu kodów (czyszczenie formularza). */
  onDone: () => void
  /** Nowe kody zapasowe do pokazania raz. */
  onNewCodes: (codes: Array<string>) => void
}

/** Wyłączenie 2FA i nowe kody zapasowe: oba wymagają hasła albo kodu z aplikacji. */
export function useTwoFactorActions(props: TwoFactorActionsOptions) {
  const { onDone, onNewCodes } = props

  const messages = useMessages({ dictionary: settingsMessages }).security
  const disable = useDataMutation({
    callback: (identity: IdentityInput) =>
      accountApi.twoFactorDisable(identity),
    options: {
      invalidate: [accountKeys.security],
      success: messages.disabled,
      onSuccess: onDone,
    },
  })
  const regenerate = useDataMutation({
    callback: (identity: IdentityInput) =>
      accountApi.newRecoveryCodes(identity),
    options: {
      invalidate: [accountKeys.security],
      onSuccess: (result) => {
        onDone()
        onNewCodes(result.recoveryCodes)
      },
    },
  })

  return { disable, regenerate }
}

export interface TwoFactorSetupOptions {
  hasPassword: boolean
  onEnabled: (codes: Array<string>) => void
}

export interface TwoFactorEnableInput {
  code: string
  password: string
}

/**
 * Włączanie 2FA: nowy sekret przy każdym otwarciu (zapisuje się dopiero po poprawnym kodzie),
 * kod QR jako obrazek data: URL, potem potwierdzenie kodem z aplikacji (+ hasło).
 */
export function useTwoFactorSetup(props: TwoFactorSetupOptions) {
  const { hasPassword, onEnabled } = props

  const messages = useMessages({ dictionary: settingsMessages }).security
  const [secret, setSecret] = useState<TwoFactorSetup | null>(null)
  const [qrCode, setQr] = useState('')
  const start = useDataMutation({
    callback: () => accountApi.twoFactorSetup(),
    options: {
      invalidate: [],
      onSuccess: setSecret,
    },
  })
  const enable = useDataMutation({
    callback: (props: TwoFactorEnableInput) => {
      const { code, password } = props

      const confirmPassword = hasPassword ? password : undefined

      return accountApi.twoFactorEnable({
        secret: secret!.secret,
        code,
        password: confirmPassword,
      })
    },
    options: {
      invalidate: [accountKeys.security, accountKeys.sessions],
      success: messages.enabled,
      onSuccess: (result) => onEnabled(result.recoveryCodes),
    },
  })

  useEffect(() => {
    start.mutate(undefined)
  }, [])
  useEffect(() => {
    if (!secret) {
      return
    }

    // Obrazek (data: URL) zamiast wstawiania SVG jako HTML: nic z niego nie może się wykonać.
    void import('qrcode').then((QR) =>
      QR.toDataURL(secret.otpauthUrl, { margin: 1, width: 400 }).then(setQr),
    )
  }, [secret])

  return { secret, qrCode, enable }
}

/** Zalogowane urządzenia: lista sesji, wylogowanie jednej albo wszystkich poza bieżącą. */
export function useDevices() {
  const messages = useMessages({ dictionary: settingsMessages }).security
  const sessions = useQuery(sessionsQuery).data ?? []
  const revoke = useDataMutation({
    callback: (id: string) => accountApi.revokeSession(id),
    options: {
      invalidate: [accountKeys.sessions],
      success: messages.signedOut,
    },
  })
  const others = useDataMutation({
    callback: () => accountApi.revokeOtherSessions(),
    options: {
      invalidate: [accountKeys.sessions],
      success: messages.othersSignedOut,
    },
  })

  return { sessions, revoke, others }
}
