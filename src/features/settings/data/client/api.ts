import { settingsSchema } from '../dto'
import type { UserSettings } from '../dto'
import { get, send, withApply } from '#/shared/data/http'
import type { R } from '#/shared/data/http'
import { HttpMethod } from '#/lib/api-client'
import type { ApplyTo } from '#/shared/domain/apply'

export interface SettingsApi {
  get: () => R<UserSettings>
  update: (input: UserSettings, apply?: ApplyTo) => R<UserSettings>
}

/** Wywołania API (/api/v1) tej funkcji; kształt odpowiedzi sprawdzają schematy z dto.ts. */
export const settingsApi: SettingsApi = {
  get: () => get({ path: '/settings', schema: settingsSchema }),
  update: (input, apply) =>
    send({
      method: HttpMethod.PUT,
      path: withApply({ path: '/settings', apply }),
      schema: settingsSchema,
      body: input,
    }),
}
