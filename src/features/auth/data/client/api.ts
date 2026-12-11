import { EmailConfirmationKind, sessionSchema, loginResultSchema } from '../dto'
import type {
  AuthSession,
  LoginInput,
  LoginResult,
  RegisterInput,
} from '../dto'
import { apiRequest, emptyResponse, HttpMethod } from '#/lib/api-client'
import { z } from '#/lib/zod'
import { base } from '#/shared/data/http'
import type { R } from '#/shared/data/http'
import type {
  EmailConfirmation,
  GoogleAvailability,
  DemoInput,
} from '#/features/auth/data/dto'

interface AuthProps<T> {
  path: string
  schema: z.ZodType<T>
  body?: unknown
}

/** Endpointy auth: 401 oznacza złe dane, a nie wygasłą sesję — bez automatycznego odświeżania. */
const auth = <T>(props: AuthProps<T>) => {
  const { path, schema, body } = props

  return apiRequest({
    path: `${base}/auth${path}`,
    options: {
      method: HttpMethod.POST,
      schema,
      body,
      retryOnUnauthorized: false,
    },
  })
}

export interface AuthApi {
  register: (input: RegisterInput) => R<AuthSession>
  login: (input: LoginInput) => R<LoginResult>
  /** Drugi krok logowania: kod z aplikacji albo kod zapasowy. */
  loginWithCode: (mfaToken: string, code: string) => R<AuthSession>
  /** Link z e-maila: potwierdzenie adresu albo nowego adresu. */
  confirmEmail: (token: string) => R<EmailConfirmation>
  /** Odtwarza sesję z refresh tokenu (ciasteczko httpOnly). */
  restore: () => R<AuthSession>
  logout: () => R<undefined>
  forgotPassword: (email: string) => R<undefined>
  resetPassword: (token: string, password: string) => R<undefined>
  providers: () => R<GoogleAvailability>
  /** Konto demo z przykładowymi danymi, bez rejestracji (usuwane po 24 h). */
  demo: (input: DemoInput) => R<AuthSession>
}

/** Wywołania API (/api/v1) tej funkcji; kształt odpowiedzi sprawdzają schematy z dto.ts. */
export const authApi: AuthApi = {
  register: (input) =>
    auth({ path: '/register', schema: sessionSchema, body: input }),
  login: (input) =>
    auth({ path: '/login', schema: loginResultSchema, body: input }),
  loginWithCode: (mfaToken, code) =>
    auth({
      path: '/login/2fa',
      schema: sessionSchema,
      body: { mfaToken, code },
    }),
  confirmEmail: (token) =>
    auth({
      path: '/email/confirm',
      schema: z.object({ kind: z.enum(EmailConfirmationKind) }),
      body: { token },
    }),
  restore: () => auth({ path: '/refresh', schema: sessionSchema }),
  logout: () => auth({ path: '/logout', schema: emptyResponse }),
  forgotPassword: (email) =>
    auth({ path: '/forgot-password', schema: emptyResponse, body: { email } }),
  resetPassword: (token, password) =>
    auth({
      path: '/reset-password',
      schema: emptyResponse,
      body: { token, password },
    }),
  providers: () =>
    apiRequest({
      path: `${base}/auth/providers`,
      options: {
        schema: z.object({ google: z.boolean() }),
        retryOnUnauthorized: false,
      },
    }),
  demo: (input) => auth({ path: '/demo', schema: sessionSchema, body: input }),
}
