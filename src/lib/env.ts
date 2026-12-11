/**
 * Zmienne środowiskowe sprawdzane przy starcie — brak/literówka = czytelny błąd od razu.
 * Bez Zod, bo ten moduł trafia do każdej strony, a landing ma ładować jak najmniej JS.
 */
interface Env {
  /** Pusty = API pod tym samym adresem co strona (/api/v1). */
  VITE_API_URL: string
  VITE_APP_URL: string
  VITE_POSTHOG_KEY?: string
  VITE_POSTHOG_HOST?: string
}

interface UrlProps {
  name: string
  value: unknown
  fallback?: string
}

function url(props: UrlProps): string {
  const { name, value, fallback } = props

  const isValueStringAndNotEmpty = typeof value === 'string' && value !== ''

  const raw = isValueStringAndNotEmpty ? value : fallback
  const isMissing = raw === undefined
  if (isMissing) {
    throw new Error(`Brak zmiennej środowiskowej ${name}.`)
  }

  try {
    return new URL(raw).toString().replace(/\/$/, '')
  } catch {
    throw new Error(
      `Zmienna ${name} musi być pełnym adresem URL, a jest: "${raw}".`,
    )
  }
}

interface OptionalProps {
  value: unknown
}

const optional = (props: OptionalProps) => {
  const { value } = props

  const isValueStringAndNotEmpty = typeof value === 'string' && value !== ''

  const presentValue = isValueStringAndNotEmpty ? value : undefined

  return presentValue
}

const source = import.meta.env as Record<string, unknown>

const hasApiUrl = optional({ value: source.VITE_API_URL })

const apiUrl = hasApiUrl
  ? url({ name: 'VITE_API_URL', value: source.VITE_API_URL })
  : ''
const hasPosthogHost = optional({ value: source.VITE_POSTHOG_HOST })

const posthogHost = hasPosthogHost
  ? url({ name: 'VITE_POSTHOG_HOST', value: source.VITE_POSTHOG_HOST })
  : undefined

export const environment: Env = {
  VITE_API_URL: apiUrl,
  VITE_APP_URL: url({
    name: 'VITE_APP_URL',
    value: source.VITE_APP_URL,
    fallback: 'http://localhost:3000',
  }),
  VITE_POSTHOG_KEY: optional({ value: source.VITE_POSTHOG_KEY }),
  VITE_POSTHOG_HOST: posthogHost,
}
