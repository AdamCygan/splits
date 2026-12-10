/**
 * Języki aplikacji. Angielski jest domyślny (rynek docelowy, SEO),
 * polski to drugi język do wyboru w przełączniku.
 */
export enum Locale {
  En = 'en',
  Pl = 'pl',
}

export const locales = Object.values(Locale)

export const defaultLocale: Locale = Locale.En
export const LOCALE_COOKIE = 'app_locale'

/** Nazwy języków zawsze w ich własnym języku — tak je rozpoznaje użytkownik. */
export const localeNames: Record<Locale, string> = {
  [Locale.En]: 'English',
  [Locale.Pl]: 'Polski',
}

/** Tagi BCP 47 dla Intl (daty, liczby) i atrybutu lang. */
export const localeTags: Record<Locale, string> = {
  [Locale.En]: 'en-US',
  [Locale.Pl]: 'pl-PL',
}

export const isLocale = (value: unknown): value is Locale =>
  typeof value === 'string' &&
  (locales as ReadonlyArray<string>).includes(value)
