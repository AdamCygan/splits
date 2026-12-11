/** Komórka CSV: cudzysłowy, gdy trzeba, i ochrona przed formułami w arkuszu. */
export function csvCell(value: string | number | boolean | null) {
  const noValue = value === null

  const text = noValue ? '' : String(value)
  // Formuły w arkuszu (=, +, -, @) neutralizujemy apostrofem, żeby tekst nie wykonał się w Excelu.
  const looksLikeFormula = /^[=+\-@\t\r]/.test(text)

  const safe = looksLikeFormula ? `'${text}` : text

  const needsQuotes = /[",;\n\r]/.test(safe)

  const quotedCell = needsQuotes ? `"${safe.replace(/"/g, '""')}"` : safe

  return quotedCell
}

export interface ToCsvProps {
  rows: ReadonlyArray<ReadonlyArray<string | number | boolean | null>>
}

/** Wiersze jako CSV (RFC 4180: przecinki, CRLF, nowa linia na końcu). */
export function toCsv(props: ToCsvProps) {
  const { rows } = props

  return `${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`
}
