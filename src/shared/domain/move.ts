export interface MoveProps<T> {
  list: ReadonlyArray<T>
  from: number
  to: number
}

export function move<T>({ list, from, to }: MoveProps<T>): Array<T> {
  const copy = [...list]
  const [item] = copy.splice(from, 1)

  copy.splice(to, 0, item!)

  return copy
}
