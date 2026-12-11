export interface PercentOfProps {
  part: number
  total: number
  limit?: boolean
}

/** Udział `part` w `total` w pełnych procentach (0, gdy `total` ≤ 0). `cap` przycina do 100. */
export function percentOf(props: PercentOfProps) {
  const { part, total, limit = false } = props

  const isEmptyTotal = total <= 0
  if (isEmptyTotal) {
    return 0
  }

  const value = Math.round((part / total) * 100)

  const percent = limit ? Math.min(100, value) : value

  return percent
}

export interface MaxOfProps {
  values: ReadonlyArray<number | null | undefined>
}

/** Największa znana wartość (null pomijane); null, gdy nie ma żadnej. */
export function maxOf(props: MaxOfProps) {
  const { values } = props

  const known = values.filter((part): part is number => {
    const hasPartAndHasPart = part !== null && part !== undefined

    return hasPartAndHasPart
  })

  const max = known.length ? Math.max(...known) : null

  return max
}
