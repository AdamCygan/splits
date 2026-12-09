import { expect, test } from '@playwright/test'
import {
  chooseAccountAction,
  expectNoA11yViolations,
  signInWithSamples,
} from './helpers'

test.describe('account on the public site', () => {
  test('Should show a guest the sign-in buttons without asking the server', async ({
    page,
  }) => {
    const sessionChecks: Array<string> = []

    page.on('request', (request) => {
      const isSessionCheck = request.url().includes('/api/v1/auth/refresh')
      if (isSessionCheck) {
        sessionChecks.push(request.url())
      }
    })
    await page.goto('/')
    const header = page.getByRole('banner')

    await expect(header.getByRole('link', { name: 'Log in' })).toBeVisible()
    await expect(
      header.getByRole('link', { name: 'Sign up free' }),
    ).toBeVisible()
    await page.waitForLoadState('networkidle')
    expect(sessionChecks).toEqual([])
  })

  test('Should show the account menu on the home page after signing in', async ({
    page,
  }) => {
    await signInWithSamples({ page })
    // Panel zdążył przywrócić sesję (wtedy przeglądarka zapamiętuje, że jest zalogowana).
    await expect(
      page.getByRole('heading', { level: 1, name: 'Today' }),
    ).toBeVisible()
    await page.goto('/')
    const header = page.getByRole('banner')

    await expect(
      header.getByRole('link', { name: 'Open the app' }),
    ).toBeVisible()
    await expect(header.getByRole('link', { name: 'Log in' })).toHaveCount(0)

    await page.getByRole('button', { name: 'Account menu' }).click()
    const sheet = page.getByRole('dialog')

    await expect(
      sheet.getByRole('link', { name: 'Open the app' }),
    ).toBeVisible()
    // Motyw i format godziny są tylko w panelu.
    await expect(sheet.getByRole('radiogroup')).toHaveCount(0)
    await expect(sheet.getByRole('group', { name: 'Language' })).toBeVisible()
    await expectNoA11yViolations({ page })
    await page.keyboard.press('Escape')

    await chooseAccountAction({ page, name: 'Log out' })
    await expect(header.getByRole('link', { name: 'Log in' })).toBeVisible()
  })

  test('Should fit the whole account menu on a phone screen', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'The phone layout opens the menu as a sheet')
    await signInWithSamples({ page })
    await page.getByRole('button', { name: 'Account menu' }).click()
    const sheet = page.getByRole('dialog')
    const logOut = sheet.getByRole('button', { name: 'Log out' })

    await logOut.scrollIntoViewIfNeeded()
    await expect(logOut).toBeInViewport()
    await sheet.locator('label').filter({ hasText: 'Dark' }).click()
    await expect(page.locator('html')).toHaveClass(/dark/)
    await expectNoA11yViolations({ page })
  })
})
