import { useSyncExternalStore } from 'react'

export interface CreateLocalStoreProps<T extends string> {
  key: string
  values: ReadonlyArray<T>
  fallback: T
}

/**
 * Mała preferencja tej przeglądarki w localStorage (motyw, format godziny): jedna z
 * dozwolonych wartości, z domyślną, która nie jest zapisywana. Bez localStorage (tryb
 * prywatny) wartość żyje w pamięci do odświeżenia. Komponenty czytają ją przez `use()`
 * i przerysowują się po `set()`.
 */
export function createLocalStore<T extends string>(
  props: CreateLocalStoreProps<T>,
) {
  const { key, values, fallback } = props

  const listeners = new Set<() => void>()
  let memory: T = fallback

  const read = (): T => {
    try {
      const item = localStorage.getItem(key)

      const hasItemAndIsItemInValues =
        item !== null && (values as ReadonlyArray<string>).includes(item)

      const storedValue = hasItemAndIsItemInValues ? (item as T) : fallback

      return storedValue
    } catch {
      return memory
    }
  }

  const set = (value: T) => {
    memory = value

    try {
      const isDefault = value === fallback
      if (isDefault) {
        localStorage.removeItem(key)
      } else {
        localStorage.setItem(key, value)
      }
    } catch {
      // Bez localStorage zostaje wartość w pamięci.
    }

    listeners.forEach((listener) => listener())
  }

  const subscribe = (listener: () => void) => {
    listeners.add(listener)

    return () => {
      listeners.delete(listener)
    }
  }

  const use = (): T => useSyncExternalStore(subscribe, read, () => fallback)

  return { key, read, set, subscribe, use }
}
