import { expect, test } from '@playwright/test'
import {
  chooseAccountAction,
  expectNoA11yViolations,
  signInWithSamples,
} from './helpers'
import { Locale } from '../../src/i18n/config'

const unique = () =>
  `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

test.describe('accounts on the real server', () => {
  test('Should sign up, log out and log back in', async ({ page }) => {
    const name = `ada${unique()}`

    await page.goto('/register')
    await expectNoA11yViolations({ page })
    await page.getByLabel('Username').fill(name)
    await page.getByLabel('Email').fill(`${name}@example.com`)
    await page.getByLabel('Password', { exact: true }).fill('correct horse 42')
    await page.getByRole('checkbox').check()
    await page.getByRole('button', { name: /create/i }).click()
    await expect(page).toHaveURL(/\/app\/settings/)

    // Sesja przetrwa odświeżenie strony (refresh token w ciasteczku httpOnly).
    await page.reload()
    await expect(page).toHaveURL(/\/app\/settings/)

    // Wylogowanie siedzi w menu konta (awatar), widocznym w każdym układzie.
    await chooseAccountAction({ page, name: 'Log out' })
    await expect(page).toHaveURL(/\/login/)
    await page.goto('/app')
    await expect(page).toHaveURL(/\/login/)

    await page.getByLabel('Username or email').fill(`${name}@example.com`)
    await page.getByLabel('Password').fill('wrong password 1')
    await page.getByRole('button', { name: 'Log in' }).click()
    await expect(page.getByRole('alert')).toContainText('isn’t right')
    await page.getByLabel('Password').fill('correct horse 42')
    await page.getByRole('button', { name: 'Log in' }).click()
    await expect(page).toHaveURL(/\/app/)
    await expect(
      page.getByRole('heading', { level: 1, name: 'Today' }),
    ).toBeVisible()
  })

  test('Should allow each username only once', async ({ page }) => {
    const name = `bob${unique()}`

    await page.request.post('/api/v1/auth/register', {
      data: {
        username: name,
        email: `${name}@example.com`,
        password: 'correct horse 42',
        locale: Locale.En,
      },
    })
    await page.goto('/register')
    await page.getByLabel('Username').fill(name.toUpperCase())
    await page.getByLabel('Email').fill(`other-${name}@example.com`)
    await page.getByLabel('Password', { exact: true }).fill('correct horse 42')
    await page.getByRole('checkbox').check()
    await page.getByRole('button', { name: /create/i }).click()
    await expect(
      page.getByText('This username is already taken.'),
    ).toBeVisible()
  })

  test('Should show the forgot and reset password pages', async ({ page }) => {
    await page.goto('/forgot-password')
    await page.getByLabel('Email').fill('nobody@example.com')
    await page.getByRole('button', { name: 'Send link' }).click()
    await expect(
      page.getByRole('heading', { name: 'Check your inbox' }),
    ).toBeVisible()

    await page.goto('/reset-password')
    await expect(page.getByRole('alert')).toContainText('incomplete')
    await page.goto('/reset-password?token=this-is-not-a-real-token')
    await expectNoA11yViolations({ page })
    await page
      .getByLabel('New password', { exact: true })
      .fill('brand new pass 7')
    await page.getByLabel('Repeat the new password').fill('brand new pass 7')
    await page.getByRole('button', { name: 'Save new password' }).click()
    await expect(page.getByRole('alert')).toContainText('expired')
  })

  test('Should hide Google sign-in when it is not configured', async ({
    page,
  }) => {
    await page.goto('/login')
    await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible()
    await expect(
      page.getByRole('link', { name: 'Continue with Google' }),
    ).toHaveCount(0)
    await page.goto('/login?error=google_unavailable')
    await expect(page.getByRole('alert')).toContainText('Google')
  })
})

test.describe('session expiry', () => {
  test('Should sign you out and send you to log in when the session expires', async ({
    page,
  }) => {
    await signInWithSamples({ page })
    await page.goto('/app/tasks')
    await expect(
      page.getByRole('heading', { level: 1, name: 'Tasks' }),
    ).toBeVisible()

    // Sesja wygasa: nie ma ciasteczka odświeżania, a API odrzuca dotychczasowy token.
    await page.context().clearCookies()
    await page.route('**/api/v1/time-entries**', (route) =>
      route.fulfill({
        status: 401,
        contentType: 'application/problem+json',
        body: JSON.stringify({ status: 401, code: 'auth.invalid_token' }),
      }),
    )
    await page.getByRole('link', { name: 'Today' }).click()

    await expect(page).toHaveURL(/\/login\?/)
    const url = new URL(page.url())

    expect(url.searchParams.get('expired')).toBe('true')
    expect(url.searchParams.get('redirect')).toMatch(/^\/app/)
    await expect(page.getByText(/Your session expired/)).toBeVisible()
    await expectNoA11yViolations({ page })
  })

  test('Should renew the session before it expires, without failed requests', async ({
    page,
  }) => {
    await page.clock.install()
    await signInWithSamples({ page })
    await expect(
      page.getByRole('heading', { level: 1, name: 'Today' }),
    ).toBeVisible()
    const rejected: Array<string> = []

    page.on('response', (response) => {
      const isRejected = response.status() === 401
      if (isRejected) {
        rejected.push(response.url())
      }
    })

    // Kwadrans przerwy: access token wygasł, przeglądarka już usunęła jego ciasteczko.
    await page.clock.fastForward('16:00')
    await page.context().clearCookies({ name: 'access_token' })
    const renewal = page.waitForResponse('**/api/v1/auth/refresh')

    await page.getByRole('link', { name: 'Tasks' }).click()

    expect((await renewal).status()).toBe(200)
    await expect(
      page.getByRole('heading', { level: 1, name: 'Tasks' }),
    ).toBeVisible()
    await page.waitForLoadState('networkidle')
    expect(rejected).toEqual([])
    await expect(page).toHaveURL(/\/app\/tasks/)
  })

  test('Should never expose session tokens to the page', async ({ page }) => {
    const bodies: Array<string> = []

    page.on('response', async (response) => {
      const isAuth = response.url().includes('/api/v1/auth/')
      if (isAuth) {
        bodies.push(await response.text().catch(() => ''))
      }
    })
    await signInWithSamples({ page })
    await page.reload()
    await expect(
      page.getByRole('heading', { level: 1, name: 'Today' }),
    ).toBeVisible()
    const cookies = await page.context().cookies()
    const sessionCookies = cookies
      .filter((cookie) => /^(access|refresh)_token$/.test(cookie.name))
      .sort((left, right) => left.name.localeCompare(right.name))

    expect(
      sessionCookies.map(({ name, httpOnly, sameSite }) => ({
        name,
        httpOnly,
        sameSite,
      })),
    ).toEqual(
      ['access_token', 'refresh_token'].map((name) => ({
        name,
        httpOnly: true,
        sameSite: 'Strict',
      })),
    )
    expect(await page.evaluate(() => document.cookie)).not.toMatch(/token/)
    const leaks = sessionCookies.filter((cookie) =>
      bodies.some((body) => body.includes(cookie.value)),
    )

    expect(leaks).toEqual([])
  })
})
