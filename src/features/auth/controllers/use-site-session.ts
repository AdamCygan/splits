import { useEffect } from 'react'
import {
  ensureSession,
  signOut,
  useCurrentUser,
  wasSignedInHere,
} from '#/features/auth/data/client/session'

/**
 * Sesja na stronie publicznej: pytamy serwer tylko w przeglądarce, która była zalogowana
 * (znacznik w localStorage), więc goście nie wysyłają żadnego żądania.
 */
export function useSiteSession() {
  const user = useCurrentUser()

  useEffect(() => {
    const shouldCheck = !user && wasSignedInHere()
    if (shouldCheck) {
      void ensureSession()
    }
  }, [user])

  const signOutValue = () => void signOut()

  return { user, signOut: signOutValue }
}
