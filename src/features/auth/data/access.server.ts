import { ACCESS_TOKEN_MINUTES } from './tokens.server'

/**
 * Natychmiastowe odcięcie dostępu po zablokowaniu albo usunięciu konta.
 * Access token (JWT) jest ważny do 15 minut i nie da się go cofnąć, więc pamiętamy
 * odcięte konta przez ten czas. Refresh tokeny są unieważniane w bazie, dlatego po 15 minutach
 * lista nie jest już potrzebna. Przy kilku maszynach inne maszyny odetną konto najpóźniej po 15 minutach.
 */
const cutOff = new Map<string, number>()

export interface CutAccessProps {
  userId: string
}

export function cutAccess(props: CutAccessProps) {
  const { userId } = props

  cutOff.set(userId, Date.now() + ACCESS_TOKEN_MINUTES * 60_000)
}

export interface RestoreAccessProps {
  userId: string
}

export function restoreAccess(props: RestoreAccessProps) {
  const { userId } = props

  cutOff.delete(userId)
}

export interface IsCutOffProps {
  userId: string
}

export function isCutOff(props: IsCutOffProps) {
  const { userId } = props

  const until = cutOff.get(userId)
  const hasNoCutOff = until === undefined
  if (hasNoCutOff) {
    return false
  }

  const isStillCutOff = until > Date.now()
  if (isStillCutOff) {
    return true
  }

  cutOff.delete(userId)

  return false
}
