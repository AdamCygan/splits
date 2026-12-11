export interface MoveProps<T> {
  list: ReadonlyArray<T>
  from: number
  to: number
}

export function move<T>(props: MoveProps<T>): Array<T> {
  const { list, from, to } = props

  const copy = [...list]
  const [item] = copy.splice(from, 1)

  copy.splice(to, 0, item!)

  return copy
}
