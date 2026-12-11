import { createFileRoute, redirect } from '@tanstack/react-router'
import { AdminLayout } from '#/features/admin/views/admin-layout'
import { getLocale } from '#/i18n/locale'
import { adminMessages } from '#/i18n/messages/admin'
import { site } from '#/config/site'
import { isAdmin } from '#/shared/domain/roles'

/**
 * Panel administratora. Przekierowanie to tylko wygoda: dostępu pilnuje serwer,
 * który przy każdym żądaniu /api/v1/admin sprawdza rolę w bazie.
 */
export const Route = createFileRoute('/app/admin')({
  beforeLoad: async () => {
    const { getCurrentUser } =
      await import('#/features/auth/data/client/session')
    const isNotAdmin = !isAdmin({ roles: getCurrentUser()?.roles ?? 0 })
    if (isNotAdmin) {
      throw redirect({ to: '/app' })
    }
  },
  head: () => ({
    meta: [{ title: `${adminMessages[getLocale()].seoTitle} | ${site.name}` }],
  }),
  component: AdminLayout,
})
