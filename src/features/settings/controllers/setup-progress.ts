import { useSyncExternalStore } from 'react'
import { getCurrentUser } from '#/features/auth/data/client/session'

interface SetupCache {
  key: string
  raw: string
  value: Array<SetupStep>
}

/**
 * Lista kroków "na start": krok, który nie wynika z danych (np. przejrzana skala SP),
 * odhaczamy po pierwszym zapisie w danej sekcji. To wygoda per przeglądarka, więc localStorage.
 */
export enum SetupStep {
  Workday = 'workday',
  Sprints = 'sprints',
  StoryPoints = 'storyPoints',
  WorkTypes = 'workTypes',
  Templates = 'templates',
}

const listeners = new Set<() => void>()
const key = () => `setup:${getCurrentUser()?.id ?? 'anon'}`

function read(): Array<SetupStep> {
  try {
    return JSON.parse(
      window.localStorage.getItem(key()) ?? '[]',
    ) as Array<SetupStep>
  } catch {
    return []
  }
}

let cache: SetupCache | null = null

function snapshot(): Array<SetupStep> {
  let raw = '[]'

  try {
    raw = window.localStorage.getItem(key()) ?? '[]'
  } catch {
    /* zablokowany storage */
  }

  const cached = cache
  const isCached = cached && cached.key === key() && cached.raw === raw
  if (isCached) {
    return cached.value
  }

  cache = { key: key(), raw, value: read() }

  return cache.value
}

export interface MarkSetupStepProps {
  step: SetupStep
}

export function markSetupStep(props: MarkSetupStepProps) {
  const { step } = props

  const steps = read()
  const isDone = steps.includes(step)
  if (isDone) {
    return
  }

  try {
    window.localStorage.setItem(key(), JSON.stringify([...steps, step]))
  } catch {
    /* zablokowany storage: krok po prostu nie zostanie zapamiętany */
  }

  listeners.forEach((listener) => listener())
}

export function useSetupSteps(): ReadonlyArray<SetupStep> {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)

      return () => listeners.delete(listener)
    },
    snapshot,
    () => [],
  )
}
