import AxeBuilder from '@axe-core/playwright'
import { expect, request, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { Locale } from '../../src/i18n/config'
import type { SubscriptionStatus } from '../../src/features/billing/domain/stripe-statuses'
import { Role } from '../../src/shared/domain/roles'

interface StoredSession {
  user: SampleAccount
}

export interface SampleAccountOptions {
  locale?: Locale
  /** Domyślnie potwierdzony adres e-mail. */
  emailVerified?: boolean
  /** Subskrypcja Pro w danym stanie Stripe. */
  subscription?: SubscriptionStatus
  /** Rola dodana do roli klienta, np. Role.Admin. */
  role?: Role
  /** Włączone logowanie dwuetapowe. */
  twoFactor?: boolean
}

export interface SampleAccount {
  id: string
  email: string
  displayName: string
}

export interface SignInWithSamplesProps {
  page: Page
  localeOrOptions?: Locale | SampleAccountOptions
}

/**
 * Loguje do nowego konta z przykładowymi danymi (endpoint testowy, ENABLE_TEST_ROUTES=1).
 * page.request dzieli ciasteczka ze stroną, więc /app odtworzy sesję z refresh tokenu.
 */
export async function signInWithSamples(
  props: SignInWithSamplesProps,
): Promise<SampleAccount> {
  const { page, localeOrOptions = Locale.En } = props

  const isLocaleOrOptionsString = typeof localeOrOptions === 'string'

  const options = isLocaleOrOptionsString
    ? { locale: localeOrOptions }
    : localeOrOptions
  const response = await page.request.post('/api/v1/test/sample-account', {
    data: {
      locale: options.locale ?? Locale.En,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      emailVerified: options.emailVerified ?? true,
      subscription: options.subscription,
      role: options.role ?? Role.Client,
      twoFactor: options.twoFactor ?? false,
    },
  })

  expect(response.status()).toBe(201)
  const session = (await response.json()) as StoredSession

  await page.goto('/app')
  await expect(page).toHaveURL(/\/app/)

  return session.user
}

export interface CreateSampleAccountProps {
  options?: SampleAccountOptions
}

/**
 * Drugie konto z przykładowymi danymi w osobnym kontekście (bez ciasteczek strony), np. klient
 * oglądany w panelu admina. Jego logowanie to jedno zalogowane urządzenie.
 */
export async function createSampleAccount(
  props: CreateSampleAccountProps = {},
): Promise<SampleAccount> {
  const { options = {} } = props

  const context = await request.newContext({
    baseURL: test.info().project.use.baseURL,
  })
  const response = await context.post('/api/v1/test/sample-account', {
    data: {
      locale: options.locale ?? Locale.En,
      timezone: 'UTC',
      emailVerified: options.emailVerified ?? true,
      subscription: options.subscription,
      role: options.role ?? Role.Client,
      twoFactor: options.twoFactor ?? false,
    },
  })

  expect(response.status()).toBe(201)
  const session = (await response.json()) as StoredSession

  await context.dispose()

  return session.user
}

export interface SentEmail {
  subject: string
  text: string
}

export interface MailsToProps {
  page: Page
  to: string
}

/** E-maile, które serwer testowy „wysłał” na adres (od najstarszego). */
export async function mailsTo(props: MailsToProps) {
  const { page, to } = props

  const response = await page.request.get(
    `/api/v1/test/outbox?to=${encodeURIComponent(to)}`,
  )

  return (await response.json()) as Array<SentEmail>
}

export interface LastLinkProps {
  page: Page
  to: string
}

/** Ścieżka z linkiem z ostatniego e-maila na adres (np. /confirm-email?token=…). */
export async function lastLink(props: LastLinkProps) {
  const { page, to } = props

  const mail = (await mailsTo({ page, to }))
    .reverse()
    .find((sentEmail) => /token=/.test(sentEmail.text))
  const url = mail && /https?:\/\/\S+/.exec(mail.text)?.[0]
  if (!url) {
    throw new Error(`no link sent to ${to}`)
  }

  const { pathname, search } = new URL(url)

  return pathname + search
}

export interface LastCodeProps {
  page: Page
  to: string
}

/** 6-cyfrowy kod z ostatniego e-maila na adres. */
export async function lastCode(props: LastCodeProps) {
  const { page, to } = props

  const mail = (await mailsTo({ page, to })).at(-1)
  const code = mail && /^(\d{6})$/m.exec(mail.text)?.[1]
  if (!code) {
    throw new Error(`no code sent to ${to}`)
  }

  return code
}

export interface SettleAnimationsProps {
  page: Page
}

/**
 * Czeka, aż skończą się skończone animacje i przejścia CSS (np. wjazd powiadomienia).
 * axe liczy kontrast z bieżącej przezroczystości, więc w trakcie animacji widzi za słaby tekst.
 * Animacje bez końca (wskaźnik ładowania, pulsujący timer) i sterowane przewijaniem
 * (paski na landingu, animation-timeline: view()) są pomijane.
 */
export async function settleAnimations(props: SettleAnimationsProps) {
  const { page } = props

  await page.waitForFunction(() =>
    document.getAnimations().every((animation) => {
      const isSettledAnimation =
        animation.playState !== 'running' ||
        animation.timeline !== document.timeline ||
        animation.effect?.getComputedTiming().endTime === Infinity

      return isSettledAnimation
    }),
  )
}

export interface ExpectNoA11yViolationsProps {
  page: Page
}

/** Zero naruszeń WCAG 2.2 A/AA wg axe. */
export async function expectNoA11yViolations(
  props: ExpectNoA11yViolationsProps,
) {
  const { page } = props

  await settleAnimations({ page })
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  const summary = results.violations.map(
    (violation) =>
      `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`,
  )

  expect(summary).toEqual([])
}

export interface OpenTaskFiltersProps {
  page: Page
}

/** Na telefonie filtry zadań są zwinięte pod przyciskiem „Filters”: rozwija go, jeśli jest. */
export async function openTaskFilters(props: OpenTaskFiltersProps) {
  const { page } = props

  const toggle = page.getByRole('button', { name: /^Filters/ })
  const isToggleVisible = await toggle.isVisible()
  if (isToggleVisible) {
    await toggle.click()
  }
}

interface CaseTitleProps<TCase> {
  title: string
  item: TCase
}

/** Tytuł przypadku jak w it.each: `%s` = wartość, `$pole` = pole obiektu. */
function caseTitle<TCase>(props: CaseTitleProps<TCase>) {
  const { title, item } = props

  const isObject = typeof item === 'object' && item !== null
  if (isObject) {
    return title.replace(/\$(\w+)/g, (_unused, key: string) =>
      String((item as Record<string, unknown>)[key]),
    )
  }

  return title.replace('%s', String(item))
}

export interface TestEachProps<TCase> {
  cases: ReadonlyArray<TCase>
}

/**
 * Odpowiednik it.each dla Playwrighta (który go nie ma): osobny test na każdy przypadek,
 * więc raport pokazuje, która strona albo który wariant nie przeszedł.
 */
export function testEach<TCase>(props: TestEachProps<TCase>) {
  const { cases } = props

  return (title: string, body: (item: TCase, page: Page) => Promise<void>) => {
    cases.forEach((item) => {
      test(caseTitle({ title, item }), async ({ page }) => body(item, page))
    })
  }
}

interface OpenAccountMenuProps {
  page: Page
}

/**
 * Otwiera menu konta: na komputerze lista rozwijana (role menu), na telefonie okno od dołu.
 * Zwraca, czy to okno, żeby wybór pozycji działał w obu układach.
 */
async function openAccountMenu(props: OpenAccountMenuProps) {
  const { page } = props

  await page
    .getByRole('button', { name: /^Account menu/ })
    .locator('visible=true')
    .click()
  const menu = page.getByRole('menu')
  const sheet = page.getByRole('dialog')

  await expect(menu.or(sheet).first()).toBeVisible()

  const isSheet = await sheet.isVisible()

  return { isSheet, sheet }
}

export interface ChooseAccountActionProps {
  page: Page
  name: string | RegExp
}

/** Akcja z menu konta (np. „Log out”), w liście rozwijanej albo w oknie na telefonie. */
export async function chooseAccountAction(props: ChooseAccountActionProps) {
  const { page, name } = props

  const { isSheet, sheet } = await openAccountMenu({ page })
  const item = isSheet
    ? sheet.getByRole('button', { name }).or(sheet.getByRole('link', { name }))
    : page.getByRole('menuitem', { name })

  await item.click()
}

export interface ChooseAccountOptionProps {
  page: Page
  name: string | RegExp
}

/** Opcja z menu konta (motyw, format godziny, język) w obu układach. */
export async function chooseAccountOption(props: ChooseAccountOptionProps) {
  const { page, name } = props

  const { isSheet, sheet } = await openAccountMenu({ page })
  const option = isSheet
    ? sheet.locator('label').filter({ hasText: name })
    : page.getByRole('menuitemradio', { name })

  await option.click()

  if (isSheet) {
    await page.keyboard.press('Escape')
  }
}
