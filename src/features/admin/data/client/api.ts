import {
  adminStatsSchema,
  adminUserPageSchema,
  adminUserSchema,
  adminUserDetailSchema,
  adminActionPageSchema,
} from '../dto'
import type {
  AdminActionFilter,
  AdminActionPage,
  AdminStats,
  AdminUser,
  AdminUserChange,
  AdminUserDetail,
  AdminUserFilter,
  AdminUserPage,
} from '../dto'
import { invoiceSchema } from '#/features/billing/data/dto'
import type { Invoice } from '#/features/billing/data/dto'
import { emptyResponse, HttpMethod } from '#/lib/api-client'
import { z } from '#/lib/zod'
import { get, send, queryString } from '#/shared/data/http'
import type { R } from '#/shared/data/http'

/** Panel administratora: tylko dla roli „admin” (serwer sprawdza ją przy każdym żądaniu). */
export interface AdminApi {
  stats: () => R<AdminStats>
  users: (filter: AdminUserFilter) => R<AdminUserPage>
  /** Wszystkie konta z filtrami (eksport CSV; serwer zapisuje go w dzienniku). */
  exportUsers: (filter: AdminUserFilter) => R<Array<AdminUser>>
  user: (id: string) => R<AdminUserDetail>
  updateUser: (id: string, change: AdminUserChange) => R<AdminUser>
  revokeSessions: (id: string) => R<undefined>
  revokeSession: (id: string, sessionId: string) => R<undefined>
  resendVerification: (id: string) => R<undefined>
  cancelEmailChange: (id: string) => R<undefined>
  /** Wyłączenie 2FA po utracie telefonu; powód (jak sprawdzono tożsamość) do dziennika. */
  disableTwoFactor: (id: string, reason: string) => R<undefined>
  invoices: (id: string) => R<Array<Invoice>>
  /** Usunięcie konta; `confirmEmail` musi być adresem tego konta. */
  deleteUser: (id: string, confirmEmail: string) => R<undefined>
  actions: (filter: AdminActionFilter) => R<AdminActionPage>
}

/** Wywołania API (/api/v1) tej funkcji; kształt odpowiedzi sprawdzają schematy z dto.ts. */
export const adminApi: AdminApi = {
  stats: () => get({ path: '/admin/stats', schema: adminStatsSchema }),
  users: (filter) => {
    const hasPageAndHasManyPage = filter.page && filter.page > 1

    const usersPage = hasPageAndHasManyPage ? filter.page : undefined

    return get({
      path: `/admin/users${queryString({ params: { ...filter, page: usersPage } })}`,
      schema: adminUserPageSchema,
    })
  },
  exportUsers: (filter) =>
    get({
      path: `/admin/users/export${queryString({ params: { ...filter, page: undefined } })}`,
      schema: z.array(adminUserSchema),
    }),
  user: (id) =>
    get({ path: `/admin/users/${id}`, schema: adminUserDetailSchema }),
  updateUser: (id, change) =>
    send({
      method: HttpMethod.PATCH,
      path: `/admin/users/${id}`,
      schema: adminUserSchema,
      body: change,
    }),
  revokeSessions: (id) =>
    send({
      method: HttpMethod.POST,
      path: `/admin/users/${id}/revoke-sessions`,
      schema: emptyResponse,
    }),
  revokeSession: (id, sessionId) =>
    send({
      method: HttpMethod.DELETE,
      path: `/admin/users/${id}/sessions/${sessionId}`,
      schema: emptyResponse,
    }),
  resendVerification: (id) =>
    send({
      method: HttpMethod.POST,
      path: `/admin/users/${id}/email/verify`,
      schema: emptyResponse,
    }),
  cancelEmailChange: (id) =>
    send({
      method: HttpMethod.DELETE,
      path: `/admin/users/${id}/email/pending`,
      schema: emptyResponse,
    }),
  disableTwoFactor: (id, reason) =>
    send({
      method: HttpMethod.POST,
      path: `/admin/users/${id}/2fa/disable`,
      schema: emptyResponse,
      body: { reason },
    }),
  invoices: (id) =>
    get({
      path: `/admin/users/${id}/invoices`,
      schema: z.array(invoiceSchema),
    }),
  deleteUser: (id, confirmEmail) =>
    send({
      method: HttpMethod.DELETE,
      path: `/admin/users/${id}`,
      schema: emptyResponse,
      body: { confirmEmail },
    }),
  actions: (filter) => {
    const isLaterActionsPage = filter.page && filter.page > 1

    const actionsPage = isLaterActionsPage ? filter.page : undefined

    return get({
      path: `/admin/actions${queryString({ params: { ...filter, page: actionsPage } })}`,
      schema: adminActionPageSchema,
    })
  },
}
