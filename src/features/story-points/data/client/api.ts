import { scaleSchema } from '../dto'
import type { SpScaleStep } from '../dto'
import { get, send, withApply } from '#/shared/data/http'
import type { R } from '#/shared/data/http'
import { HttpMethod } from '#/lib/api-client'
import type { ApplyTo } from '#/shared/domain/apply'

export interface SpScaleApi {
  get: () => R<Array<SpScaleStep>>
  replace: (
    steps: Array<Omit<SpScaleStep, 'id'>>,
    apply?: ApplyTo,
  ) => R<Array<SpScaleStep>>
}

/** Wywołania API (/api/v1) tej funkcji; kształt odpowiedzi sprawdzają schematy z dto.ts. */
export const spScaleApi: SpScaleApi = {
  get: () => get({ path: '/story-point-scale', schema: scaleSchema }),
  replace: (steps, apply) =>
    send({
      method: HttpMethod.PUT,
      path: withApply({ path: '/story-point-scale', apply }),
      schema: scaleSchema,
      body: {
        steps,
      },
    }),
}
