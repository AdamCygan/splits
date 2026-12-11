import {
  enableTwoFactorRequest,
  revokeOtherSessionsRequest,
  changePasswordRequest,
  deleteAccountRequest,
  exportAccount,
  requestEmailChange,
  disableTwoFactorRequest,
  newRecoveryCodesRequest,
  updateProfile,
  cancelEmailChange,
  resendVerification,
  setupTwoFactor,
  listSessions,
  revokeOwnSession,
  sendDeleteCode,
  currentUser,
} from '../data/server/repository.server'
import { Hono } from 'hono'
import { newRecoveryCodes } from '#/features/auth/data/server/totp.server'
import type { AppEnv } from '#/server/http/context'
import { body } from '#/server/http/inputs'
import {
  deleteAccountInput,
  emailChangeInput,
  identityInput,
  passwordChangeInput,
  profileInput,
  totpEnableInput,
} from '../data/server/inputs.server'
import { rateLimit } from '#/server/http/rate-limit'
import { clearSessionCookies } from '#/features/auth/controllers/http.server'
import { toUser } from '#/features/auth/data/server/mappers.server'
import { securityStatus } from '../data/server/notifications.server'

export const accountRoutes = new Hono<AppEnv>()
  .get('/', async (context) =>
    context.json(
      toUser({ userRow: await currentUser({ userId: context.get('userId') }) }),
    ),
  )

  /**
   * Eksport wszystkich danych konta do pliku JSON (prawo do przenoszenia danych, RODO art. 20).
   * Bez haseł, tokenów i identyfikatorów Stripe.
   */
  .get('/export', async (context) => {
    const userId = context.get('userId')

    rateLimit({ key: `export:${userId}`, max: 10, windowMs: 60 * 60_000 })
    context.header(
      'Content-Disposition',
      `attachment; filename="timeblame-export-${new Date().toISOString().slice(0, 10)}.json"`,
    )

    return context.json(await exportAccount({ userId }))
  })

  .put('/profile', async (context) => {
    const userId = context.get('userId')
    const input = await body({ context, schema: profileInput })

    return context.json(await updateProfile({ userId, input }))
  })

  /**
   * Zmiana e-maila: hasło (i kod 2FA, jeśli włączone), potem link na nowy adres.
   * Adres zmienia się dopiero po kliknięciu, stary dostaje ostrzeżenie.
   */
  .post('/email', async (context) => {
    const userId = context.get('userId')

    rateLimit({ key: `email-change:${userId}`, max: 5, windowMs: 60 * 60_000 })
    const input = await body({ context, schema: emailChangeInput })
    const email = input.email.trim()

    await requestEmailChange({ userId, input, email })

    return context.body(null, 204)
  })

  /** Rezygnacja ze zmiany e-maila (link przestaje działać). */
  .delete('/email/pending', async (context) => {
    await cancelEmailChange({ userId: context.get('userId') })

    return context.body(null, 204)
  })

  /** Ponowne wysłanie linku potwierdzającego adres. */
  .post('/email/verify', async (context) => {
    const userId = context.get('userId')

    await resendVerification({ userId })

    return context.body(null, 204)
  })

  /** Stan bezpieczeństwa: potwierdzenie adresu, oczekująca zmiana, 2FA, Google, kody. */
  .get('/security', async (context) =>
    context.json(
      await securityStatus({
        user: await currentUser({ userId: context.get('userId') }),
      }),
    ),
  )

  /** Początek włączania 2FA: nowy sekret do zeskanowania (zapisuje się dopiero po kodzie). */
  .post('/2fa/setup', async (context) => {
    const user = await currentUser({ userId: context.get('userId') })

    return context.json(setupTwoFactor({ user }))
  })

  /** Włączenie 2FA: kod z aplikacji dla tego sekretu (+ hasło); zwraca kody zapasowe raz. */
  .post('/2fa/enable', async (context) => {
    const userId = context.get('userId')

    rateLimit({ key: `2fa:${userId}`, max: 10, windowMs: 15 * 60_000 })
    const input = await body({ context, schema: totpEnableInput })
    const codes = newRecoveryCodes()

    return context.json(
      await enableTwoFactorRequest({
        userId,
        input,
        currentSession: context.get('sessionId'),
        codes,
      }),
    )
  })

  /** Wyłączenie 2FA: hasło (jeśli jest) i aktualny kod albo kod zapasowy. */
  .post('/2fa/disable', async (context) => {
    const userId = context.get('userId')

    rateLimit({ key: `2fa:${userId}`, max: 10, windowMs: 15 * 60_000 })
    const input = await body({ context, schema: identityInput })

    await disableTwoFactorRequest({ userId, input })

    return context.body(null, 204)
  })

  /** Nowe kody zapasowe (stare przestają działać); wymaga kodu 2FA. */
  .post('/2fa/recovery-codes', async (context) => {
    const userId = context.get('userId')

    rateLimit({ key: `2fa:${userId}`, max: 10, windowMs: 15 * 60_000 })
    const input = await body({ context, schema: identityInput })
    const codes = newRecoveryCodes()

    return context.json(await newRecoveryCodesRequest({ userId, input, codes }))
  })

  /** Urządzenia z aktywną sesją (rodziny refresh tokenów), bieżące oznaczone. */
  .get('/sessions', async (context) => {
    return context.json(
      await listSessions({
        userId: context.get('userId'),
        sessionId: context.get('sessionId'),
      }),
    )
  })

  /** Wylogowanie jednego urządzenia. */
  .delete('/sessions/:id', async (context) => {
    await revokeOwnSession({
      userId: context.get('userId'),
      id: context.req.param('id'),
    })

    return context.body(null, 204)
  })

  /** Wylogowanie wszystkich urządzeń poza tym. */
  .post('/sessions/revoke-others', async (context) => {
    const userId = context.get('userId')

    await revokeOtherSessionsRequest({
      userId,
      currentSession: context.get('sessionId'),
    })

    return context.body(null, 204)
  })

  .post('/password', async (context) => {
    const userId = context.get('userId')

    rateLimit({ key: `password:${userId}`, max: 10, windowMs: 15 * 60_000 })
    const input = await body({ context, schema: passwordChangeInput })

    await changePasswordRequest({
      userId,
      input,
      currentSession: context.get('sessionId'),
    })

    return context.body(null, 204)
  })

  /** Kod do usunięcia konta na adres konta (konto demo usuwa się samo po 24 h). */
  .post('/delete-code', async (context) => {
    const userId = context.get('userId')

    await sendDeleteCode({ userId })

    return context.body(null, 204)
  })

  .delete('/', async (context) => {
    const userId = context.get('userId')

    // Kod ma 6 cyfr: limit prób na konto chroni przed zgadywaniem.
    rateLimit({ key: `delete:${userId}`, max: 10, windowMs: 15 * 60_000 })
    const input = await body({ context, schema: deleteAccountInput })

    await deleteAccountRequest({ userId, input })
    clearSessionCookies({ context })

    return context.body(null, 204)
  })
