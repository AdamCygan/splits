import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { SubscriptionStatus } from '../../src/features/billing/domain/stripe-statuses'
import { expectNoA11yViolations, signInWithSamples } from './helpers'
import { addDays, todayIn, weekday } from '../../src/shared/domain/dates'

interface PageProps {
  page: Page
  /** Stałe godziny pracy od–do; brak = start i koniec przyciskiem. */
  hours?: [string, string]
}

/** Włącza „Mierz czas pracy” w ustawieniach dnia pracy i wraca na ekran Dziś. */
async function turnOnWorkTime(props: PageProps) {
  const { page, hours } = props

  await page.goto('/app/settings/workday')
  await page.getByRole('switch', { name: 'Track work time' }).click()

  if (hours) {
    const fieldset = page.getByRole('group', { name: 'Fixed work hours' })

    await fieldset.getByLabel('From').fill(hours[0])
    await fieldset.getByLabel('To').fill(hours[1])
  }

  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText('Changes saved')).toBeVisible()
  await page.goto('/app')
}

test.describe('work time', () => {
  test('Should stay hidden until it is turned on', async ({ page }) => {
    await signInWithSamples({ page })

    await expect(page.getByRole('region', { name: 'Work time' })).toHaveCount(0)
  })

  test('Should start and end the workday from Today', async ({ page }) => {
    await signInWithSamples({ page })
    await turnOnWorkTime({ page })
    const card = page.getByRole('region', { name: 'Work time' })

    await expect(card).toContainText('Not started yet')
    await card.getByRole('button', { name: 'Start work' }).click()
    await expect(page.getByText('Workday started')).toBeVisible()
    await expect(card).toContainText('At work since')
    await expectNoA11yViolations({ page })

    await card.getByRole('button', { name: 'End work' }).click()
    await expect(page.getByText('Workday ended')).toBeVisible()
    await expect(card.getByRole('button', { name: 'Start work' })).toBeVisible()
  })

  test('Should show when time slipped by and log a gap as an entry', async ({
    page,
  }) => {
    await signInWithSamples({ page })
    await turnOnWorkTime({ page })
    const card = page.getByRole('region', { name: 'Work time' })

    await card.getByRole('button', { name: 'Work hours' }).click()
    const dialog = page.getByRole('dialog', { name: 'Work hours' })

    await dialog.getByLabel('From').fill('09:00')
    await dialog.getByLabel('To').fill('14:00')
    await dialog.getByRole('button', { name: 'Add hours' }).click()
    await expect(page.getByText('Work hours added')).toBeVisible()
    await page.keyboard.press('Escape')

    // Przykładowy dzień: wpisy 9:15–11:25 i 12:30–13:30 oraz 65 minut wpisów bez godzin.
    await expect(card.getByText('5h', { exact: true })).toBeVisible()
    await expect(card.getByText('45m', { exact: true })).toBeVisible()
    const fill = card.getByRole('button', { name: /^Log / })

    await expect(fill).toHaveCount(3)
    await expectNoA11yViolations({ page })

    await fill.nth(1).click()
    const form = page.getByRole('region', { name: 'Log time' })

    await expect(form.getByLabel('Title')).toBeFocused()
    await expect(form.getByLabel('Start', { exact: true })).toHaveValue(/11:25/)
    await expect(form.getByLabel('End', { exact: true })).toHaveValue(/12:30/)
  })
})

/** Ostatni dzień roboczy (pon.–pt.) przed dzisiaj w strefie przykładowego konta. */
const lastWorkday = () => {
  let date = addDays({
    value: todayIn({ timeZone: 'Europe/Warsaw' }),
    days: -1,
  })
  const isWeekend = () => [0, 6].includes(weekday({ value: date }))

  while (isWeekend()) {
    date = addDays({ value: date, days: -1 })
  }

  return date
}

test.describe('unlogged gap as a break', () => {
  test('Should save a gap as a break in one click', async ({ page }) => {
    await signInWithSamples({ page })
    await turnOnWorkTime({ page })
    const card = page.getByRole('region', { name: 'Work time' })

    await card.getByRole('button', { name: 'Work hours' }).click()
    const dialog = page.getByRole('dialog', { name: 'Work hours' })

    await dialog.getByLabel('From').fill('09:00')
    await dialog.getByLabel('To').fill('14:00')
    await dialog.getByRole('button', { name: 'Add hours' }).click()
    await expect(page.getByText('Work hours added')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(card.getByRole('button', { name: /^Log / })).toHaveCount(3)

    // Pierwsza luka (9:00–9:15) to była przerwa: znika z listy, nieprzypisane maleje o 15 minut.
    await card
      .getByRole('button', { name: /^Break / })
      .first()
      .click()
    await expect(page.getByText(/^Break added/)).toBeVisible()
    await expect(card.getByRole('button', { name: /^Log / })).toHaveCount(2)
    await expect(
      card
        .locator('div', { has: page.getByText('Unlogged', { exact: true }) })
        .locator('dd'),
    ).toHaveText('30m')
  })
})

test.describe('fixed work hours and overtime', () => {
  test('Should count fixed hours on their own and add overtime in one click', async ({
    page,
  }) => {
    await signInWithSamples({ page })
    await turnOnWorkTime({ page, hours: ['09:00', '17:00'] })
    await page.goto(`/app?date=${lastWorkday()}`)
    const card = page.getByRole('region', { name: 'Work time' })

    await expect(card).toContainText('Fixed hours')
    await expect(card.getByText('8h', { exact: true })).toBeVisible()

    const overtime = card.getByRole('group', { name: 'Overtime' })

    await overtime.getByRole('button', { name: '+30 min' }).click()
    await expect(page.getByText('Overtime added')).toBeVisible()
    await expect(card.getByText('8h 30m', { exact: true })).toBeVisible()
    await overtime.getByRole('button', { name: '+1 h' }).click()
    await expect(card.getByText('9h 30m', { exact: true })).toBeVisible()
    await expect(card.getByText('1h 30m', { exact: true })).toBeVisible()
    await expectNoA11yViolations({ page })

    // Kolejne „+1 h” przedłużyło te same nadgodziny zamiast dodać drugi kawałek.
    await card.getByRole('button', { name: 'Different hours' }).click()
    const dialog = page.getByRole('dialog', { name: 'Work hours' })

    await expect(dialog.getByRole('listitem')).toHaveCount(1)
    await expect(dialog.getByRole('listitem')).toContainText('overtime')
  })
})

test.describe('quick add project', () => {
  test('Should add a project from the entry form and pick it', async ({
    page,
  }) => {
    await signInWithSamples({
      page,
      localeOrOptions: { subscription: SubscriptionStatus.Active },
    })
    const form = page.getByRole('region', { name: 'Log time' })

    await form.getByRole('button', { name: 'New project' }).click()
    const dialog = page.getByRole('dialog', { name: 'Add project' })

    await dialog.getByLabel('Name').fill('Website')
    await dialog.getByRole('button', { name: 'Add project' }).click()
    await expect(page.getByText('Project added')).toBeVisible()
    await expect(dialog).toHaveCount(0)
    await expect(
      form.getByLabel('Project', { exact: true }).locator('option:checked'),
    ).toHaveText('Website')
    // Zapis projektu nie wysłał formularza wpisu pod spodem.
    await expect(form.getByLabel('Title')).toHaveValue('')
  })

  test('Should explain the Free plan limit instead of opening the dialog', async ({
    page,
  }) => {
    await signInWithSamples({ page })
    const button = page
      .getByRole('region', { name: 'Log time' })
      .getByRole('button', { name: 'New project' })

    await expect(button).toBeDisabled()
    await expect(button).toHaveAccessibleDescription(
      'The Free plan includes one project.',
    )
  })
})
