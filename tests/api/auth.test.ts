import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { sha } from '../../src/features/auth/data/server/tokens.server'
import { database } from '#/server/db/client'
import { refreshTokens } from '#/server/db/schema'
import { client, inSequence, numbered, registered, sample } from './helpers'
import { Locale } from '../../src/i18n/config'
import type { IdBody, CodeBody, TitleBody } from './bodies'
import { ErrorReason } from '../../src/shared/domain/error-reason'

interface SessionRow {
  current: boolean
}

interface ValidationErrorBody {
  code: string
  detail: string
  errors: Record<string, unknown>
}

interface StatusBody {
  status: string
}

interface NameBody {
  name: string
}

interface Session {
  user: IdBody
}

describe('auth', () => {
  it('Should rotate the refresh token and detect reuse of an old one', async () => {
    const { apiClient } = await registered()
    const first = apiClient.cookies.get('refresh_token')!

    expect(first).toBeTruthy()

    const refreshed = await apiClient.post<Session>('/auth/refresh')

    expect(refreshed.status).toBe(200)
    const second = apiClient.cookies.get('refresh_token')!

    expect(second).not.toBe(first)

    // Tuż po wymianie stary token jeszcze działa (druga karta, zgubiona odpowiedź).
    const tab = client()

    tab.cookies.set('refresh_token', first)
    expect((await tab.post('/auth/refresh')).status).toBe(200)

    // Po oknie tolerancji użycie starego tokenu = kradzież: cała rodzina sesji przestaje działać.
    await database
      .update(refreshTokens)
      .set({ revokedAt: new Date(Date.now() - 60_000) })
      .where(eq(refreshTokens.tokenHash, sha({ value: first })))
    const thief = client()

    thief.cookies.set('refresh_token', first)
    expect((await thief.post('/auth/refresh')).status).toBe(401)
    expect((await apiClient.post('/auth/refresh')).status).toBe(401)
    expect((await tab.post('/auth/refresh')).status).toBe(401)
  })

  it('Should keep both tokens in HttpOnly cookies and out of the response body', async () => {
    const apiClient = client()
    const response = await apiClient.post<Record<string, unknown>>(
      '/auth/register',
      {
        username: `cookie${Date.now().toString(36)}`,
        email: `cookie${Date.now().toString(36)}@example.com`,
        password: 'correct horse 42',
        locale: Locale.En,
      },
    )
    const [access, refresh] = ['access_token', 'refresh_token'].map((name) =>
      response.headers
        .getSetCookie()
        .find((line) => line.startsWith(`${name}=`)),
    )

    expect(access).toMatch(/HttpOnly/)
    expect(access).toMatch(/Path=\/api\/v1;/)
    expect(access).toMatch(/SameSite=Strict/)
    expect(access).toMatch(/Max-Age=900/)
    expect(refresh).toMatch(/HttpOnly/)
    expect(refresh).toMatch(/Path=\/api\/v1\/auth/)
    expect(refresh).toMatch(/SameSite=Strict/)
    expect(Object.keys(response.body).sort()).toEqual([
      'expiresAt',
      'expiresIn',
      'user',
    ])
    expect(response.body.expiresIn).toBe(900)
    expect(JSON.stringify(response.body)).not.toContain(
      apiClient.cookies.get('access_token'),
    )
  })

  it('Should ignore a token sent in the Authorization header', async () => {
    const { apiClient } = await registered()
    const token = apiClient.cookies.get('access_token')!
    const stranger = client()
    const response = await stranger.call('GET', '/task-types', undefined, {
      Authorization: `Bearer ${token}`,
    })

    expect(response.status).toBe(401)
  })

  it('Should keep you signed in with a fresh access cookie after a refresh', async () => {
    const { apiClient } = await registered()

    // Access token wygasł (przeglądarka usuwa ciasteczko po Max-Age).
    apiClient.cookies.delete('access_token')
    expect((await apiClient.get('/task-types')).status).toBe(401)
    expect((await apiClient.post('/auth/refresh')).status).toBe(200)
    expect((await apiClient.get('/task-types')).status).toBe(200)
  })

  it('Should reject writes to app data from other sites (CSRF)', async () => {
    const { apiClient } = await registered()
    const response = await apiClient.call(
      'POST',
      '/feedback',
      { message: 'hello' },
      { Origin: 'https://evil.example' },
    )

    expect(response.status).toBe(403)
    const crossSite = await apiClient.call(
      'DELETE',
      '/account/sessions/x',
      undefined,
      { 'Sec-Fetch-Site': 'cross-site' },
    )

    expect(crossSite.status).toBe(403)
  })

  it('Should know the current device without the refresh cookie', async () => {
    const { apiClient, email } = await registered()
    const laptop = client()

    expect(
      (
        await laptop.post('/auth/login', {
          login: email,
          password: 'correct horse 42',
        })
      ).status,
    ).toBe(200)
    // Refresh token ma Path=/api/v1/auth, więc trasy konta go nie dostają; bieżącą sesję zna access token.
    const sessions = await apiClient.get<Array<SessionRow>>('/account/sessions')

    expect(sessions.body.map((session) => session.current)).toEqual([
      true,
      false,
    ])
    expect(
      (await apiClient.post('/account/sessions/revoke-others')).status,
    ).toBe(204)
    expect((await apiClient.post('/auth/refresh')).status).toBe(200)
    expect((await laptop.post('/auth/refresh')).status).toBe(401)
  })

  it('Should log out and block the old session', async () => {
    const { apiClient } = await registered()
    const token = apiClient.cookies.get('refresh_token')!

    expect((await apiClient.post('/auth/logout')).status).toBe(204)
    const again = client()

    again.cookies.set('refresh_token', token)
    expect((await again.post('/auth/refresh')).status).toBe(401)
  })

  it('Should reject cookie requests from other sites (CSRF)', async () => {
    const { apiClient } = await registered()
    const response = await apiClient.post('/auth/refresh', undefined, {
      Origin: 'https://evil.example',
    })

    expect(response.status).toBe(403)
  })

  it('Should require a valid access token for app data', async () => {
    const apiClient = client()

    expect((await apiClient.get('/task-types')).status).toBe(401)
    apiClient.cookies.set('access_token', 'not-a-jwt')
    const response = await apiClient.get<CodeBody>('/task-types')

    expect(response.status).toBe(401)
    expect(response.body.code).toBe(ErrorReason.AuthNoSession)
  })

  it('Should validate sign-up input and answer in the user’s language', async () => {
    const apiClient = client()
    const response = await apiClient.post<ValidationErrorBody>(
      '/auth/register',
      { username: 'x', email: 'nope', password: 'short', locale: Locale.Pl },
      { 'Accept-Language': 'pl-PL,pl;q=0.9' },
    )

    expect(response.status).toBe(400)
    expect(response.body.code).toBe(ErrorReason.ValidationInvalid)
    expect(response.body.detail).toBe('Popraw zaznaczone pola.')
    expect(Object.keys(response.body.errors)).toEqual(['username'])
  })

  it('Should reset a password with a one-time link', async () => {
    const { apiClient, email } = await registered()
    const logs: Array<string> = []
    const original = console.info

    console.info = (message: string) => logs.push(message)

    try {
      expect(
        (await apiClient.post('/auth/forgot-password', { email })).status,
      ).toBe(204)
      // Nieznany adres: ta sama odpowiedź, bez e-maila (nie zdradzamy, kto ma konto).
      expect(
        (
          await apiClient.post('/auth/forgot-password', {
            email: 'nobody@example.com',
          })
        ).status,
      ).toBe(204)
    } finally {
      console.info = original
    }

    expect(logs).toHaveLength(1)
    const token = /reset-password\?token=([\w-]+)/.exec(logs[0]!)![1]!

    const reset = await client().post('/auth/reset-password', {
      token,
      password: 'brand new pass 7',
    })

    expect(reset.status).toBe(204)
    const reused = await client().post<CodeBody>('/auth/reset-password', {
      token,
      password: 'brand new pass 8',
    })

    expect(reused.body.code).toBe(ErrorReason.AuthResetInvalid)

    // Stare sesje wygasły, nowe hasło działa.
    expect((await apiClient.post('/auth/refresh')).status).toBe(401)
    const login = await client().post('/auth/login', {
      login: email,
      password: 'brand new pass 7',
    })

    expect(login.status).toBe(200)
  })

  it('Should lock the account for a while after many wrong passwords', async () => {
    const { username } = await registered()
    const apiClient = client()
    const attempts = await inSequence({
      items: numbered({ count: 11 }),
      run: (index) =>
        apiClient.post(
          '/auth/login',
          { login: username, password: `wrong ${index}` },
          { 'X-Forwarded-For': `10.0.0.${index}` },
        ),
    })

    expect(attempts.at(-1)?.status).toBe(429)
  })

  it('Should create a sample account for end-to-end tests', async () => {
    const sampleUser = await sample()
    const entries = await sampleUser.get<Array<TitleBody>>(
      '/time-entries?from=2000-01-01&to=2100-01-01',
    )

    expect(entries.body.length).toBeGreaterThan(5)
    expect(
      (await sampleUser.get<Array<unknown>>('/projects')).body,
    ).toHaveLength(2)
  })

  it('Should report health and app info', async () => {
    const apiClient = client()

    expect((await apiClient.get<StatusBody>('/health')).body.status).toBe('ok')
    expect((await apiClient.get<NameBody>('/meta')).body.name).toBe('Timeblame')
    // Gość nie odróżni zmyślonego adresu od prawdziwego endpointu.
    expect((await apiClient.get('/nope')).status).toBe(401)
    const { apiClient: signedIn } = await registered()

    expect((await signedIn.get('/nope')).status).toBe(404)
  })
})
