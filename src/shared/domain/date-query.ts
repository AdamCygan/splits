import { foldText, pad2 as pad } from './text'
import { addDays, isValidDate } from './dates'

/**
 * Dzień wpisany w palecie poleceń: „dziś”/„today”, „wczoraj”/„yesterday”,
 * „przedwczoraj”, 2026-11-20, 20.11 albo 20.11.2026. Bez przyszłych dni (nie ma w nich
 * przepracowanego czasu); null, gdy tekst nie jest datą.
 */
export function parseDateQuery(raw: string, today: string): string | null {
  const query = foldText(raw.trim())
  if (!query) {
    return null
  }

  const words: Partial<Record<string, number>> = {
    today: 0,
    dzis: 0,
    dzisiaj: 0,
    yesterday: -1,
    wczoraj: -1,
    przedwczoraj: -2,
  }
  const offset = words[query]
  const hasOffset = offset !== undefined
  if (hasOffset) {
    return addDays(today, offset)
  }

  let date: string | null = null
  const isoDate = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(query)
  const dotted = /^(\d{1,2})\.(\d{1,2})(?:\.(\d{4}))?\.?$/.exec(query)
  if (isoDate) {
    date = `${isoDate[1]}-${pad(Number(isoDate[2]))}-${pad(Number(isoDate[3]))}`
  } else if (dotted) {
    const year = dotted[3] ?? today.slice(0, 4)

    date = `${year}-${pad(Number(dotted[2]))}-${pad(Number(dotted[1]))}`
    // 20.12 w styczniu to grudzień zeszłego roku, nie przyszłość.
    const isFutureDayOfMonth = !dotted[3] && isValidDate(date) && date > today
    if (isFutureDayOfMonth) {
      date = `${Number(year) - 1}${date.slice(4)}`
    }
  }

  const isInvalidDate = !date || !isValidDate(date) || date > today
  if (isInvalidDate) {
    return null
  }

  return date
}
