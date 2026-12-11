import { securityStatusSchema, activeSessionSchema } from '../dto'
import type {
  ActiveSession,
  IdentityInput,
  PasswordChangeInput,
  ProfileInput,
  SecurityStatus,
} from '../dto'
import { userSchema } from '#/features/auth/data/dto'
import type { User } from '#/features/auth/data/dto'
import { emptyResponse, HttpMethod } from '#/lib/api-client'
import { z } from '#/lib/zod'
import { get, send } from '#/shared/data/http'
import type { R } from '#/shared/data/http'
import type {
  EmailChangeInput,
  TwoFactorSetup,
  TwoFactorEnableInput,
  RecoveryCodes,
} from '#/features/account/data/dto'

export interface AccountApi {
  me: () => R<User>
  updateProfile: (input: ProfileInput) => R<User>
  changePassword: (input: PasswordChangeInput) => R<undefined>
  /** Kod do usunięcia konta na e-mail (ważny 15 minut). */
  sendDeleteCode: () => R<undefined>
  deleteAccount: (code: string) => R<undefined>
  security: () => R<SecurityStatus>
  /** Zmiana e-maila: link na nowy adres, zmiana dopiero po kliknięciu. */
  changeEmail: (input: EmailChangeInput) => R<undefined>
  cancelEmailChange: () => R<undefined>
  resendVerification: () => R<undefined>
  twoFactorSetup: () => R<TwoFactorSetup>
  twoFactorEnable: (input: TwoFactorEnableInput) => R<RecoveryCodes>
  twoFactorDisable: (input: IdentityInput) => R<undefined>
  newRecoveryCodes: (input: IdentityInput) => R<RecoveryCodes>
  sessions: () => R<Array<ActiveSession>>
  revokeSession: (id: string) => R<undefined>
  revokeOtherSessions: () => R<undefined>
  /** Wszystkie dane konta jako obiekt JSON (do pobrania jako plik). */
  exportData: () => R<unknown>
}

/** Wywołania API (/api/v1) tej funkcji; kształt odpowiedzi sprawdzają schematy z dto.ts. */
export const accountApi: AccountApi = {
  me: () => get({ path: '/account', schema: userSchema }),
  updateProfile: (input) =>
    send({
      method: HttpMethod.PUT,
      path: '/account/profile',
      schema: userSchema,
      body: input,
    }),
  changePassword: (input) =>
    send({
      method: HttpMethod.POST,
      path: '/account/password',
      schema: emptyResponse,
      body: input,
    }),
  sendDeleteCode: () =>
    send({
      method: HttpMethod.POST,
      path: '/account/delete-code',
      schema: emptyResponse,
    }),
  deleteAccount: (code) =>
    send({
      method: HttpMethod.DELETE,
      path: '/account',
      schema: emptyResponse,
      body: { code },
    }),
  security: () =>
    get({ path: '/account/security', schema: securityStatusSchema }),
  changeEmail: (input) =>
    send({
      method: HttpMethod.POST,
      path: '/account/email',
      schema: emptyResponse,
      body: input,
    }),
  cancelEmailChange: () =>
    send({
      method: HttpMethod.DELETE,
      path: '/account/email/pending',
      schema: emptyResponse,
    }),
  resendVerification: () =>
    send({
      method: HttpMethod.POST,
      path: '/account/email/verify',
      schema: emptyResponse,
    }),
  twoFactorSetup: () =>
    send({
      method: HttpMethod.POST,
      path: '/account/2fa/setup',
      schema: z.object({ secret: z.string(), otpauthUrl: z.string() }),
    }),
  twoFactorEnable: (input) =>
    send({
      method: HttpMethod.POST,
      path: '/account/2fa/enable',
      schema: z.object({ recoveryCodes: z.array(z.string()) }),
      body: input,
    }),
  twoFactorDisable: (input) =>
    send({
      method: HttpMethod.POST,
      path: '/account/2fa/disable',
      schema: emptyResponse,
      body: input,
    }),
  newRecoveryCodes: (input) =>
    send({
      method: HttpMethod.POST,
      path: '/account/2fa/recovery-codes',
      schema: z.object({ recoveryCodes: z.array(z.string()) }),
      body: input,
    }),
  sessions: () =>
    get({ path: '/account/sessions', schema: z.array(activeSessionSchema) }),
  revokeSession: (id) =>
    send({
      method: HttpMethod.DELETE,
      path: `/account/sessions/${id}`,
      schema: emptyResponse,
    }),
  revokeOtherSessions: () =>
    send({
      method: HttpMethod.POST,
      path: '/account/sessions/revoke-others',
      schema: emptyResponse,
    }),
  exportData: () => get({ path: '/account/export', schema: z.unknown() }),
}
