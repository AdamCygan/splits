export interface InSequenceProps<TItem, TResult> {
  items: ReadonlyArray<TItem>
  run: (item: TItem, index: number) => Promise<TResult>
}

/**
 * Kolejne wywołania jedno po drugim (kolejność ma znaczenie: limity, blokada logowania),
 * bez pętli w treści testu. Zwraca wyniki w tej samej kolejności.
 */
export async function inSequence<TItem, TResult>(
  props: InSequenceProps<TItem, TResult>,
): Promise<Array<TResult>> {
  const { items, run } = props

  return items.reduce<Promise<Array<TResult>>>(
    async (done, item, index) => [...(await done), await run(item, index)],
    Promise.resolve([]),
  )
}

export interface NumberedProps {
  count: number
}

/** Liczby 1…count (numery kolejnych pozycji w testach). */
export const numbered = (props: NumberedProps) => {
  const { count } = props

  return Array.from({ length: count }, (_unused, index) => index + 1)
}
