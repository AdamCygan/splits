import {
  adminFeedbackPageSchema,
  adminFeedbackSchema,
  feedbackSchema,
  feedbackScreenshotSchema,
} from '../dto'
import type {
  AdminFeedback,
  AdminFeedbackChange,
  AdminFeedbackFilter,
  AdminFeedbackPage,
  Feedback,
  FeedbackInput,
  FeedbackScreenshot,
} from '../dto'
import { z } from '#/lib/zod'
import { get, queryString, send } from '#/shared/data/http'
import type { R } from '#/shared/data/http'
import { HttpMethod } from '#/lib/api-client'

export interface FeedbackAdminApi {
  list: (filter: AdminFeedbackFilter) => R<AdminFeedbackPage>
  update: (id: string, change: AdminFeedbackChange) => R<AdminFeedback>
}

/** Zgłoszenia „Zgłoś problem / pomysł” i skrzynka zgłoszeń w panelu admina. */
export interface FeedbackApi {
  send: (input: FeedbackInput) => R<Feedback>
  /** Zrzut ekranu (PNG albo JPEG) do świeżo wysłanego zgłoszenia. */
  attach: (id: string, image: Blob) => R<FeedbackScreenshot>
  /** Moje zgłoszenia, od najnowszych (ze stanem i odpowiedzią). */
  mine: () => R<Array<Feedback>>
  admin: FeedbackAdminApi
}

/** Wywołania API (/api/v1) tej funkcji; kształt odpowiedzi sprawdzają schematy z dto.ts. */
export const feedbackApi: FeedbackApi = {
  send: (input) =>
    send({
      method: HttpMethod.POST,
      path: '/feedback',
      schema: feedbackSchema,
      body: input,
    }),
  attach: (id, image) =>
    send({
      method: HttpMethod.POST,
      path: `/feedback/${id}/screenshots`,
      schema: feedbackScreenshotSchema,
      body: image,
    }),
  mine: () => get({ path: '/feedback', schema: z.array(feedbackSchema) }),
  admin: {
    list: (filter) =>
      get({
        path: `/admin/feedback${queryString({ params: { ...filter } })}`,
        schema: adminFeedbackPageSchema,
      }),
    update: (id, change) =>
      send({
        method: HttpMethod.PATCH,
        path: `/admin/feedback/${id}`,
        schema: adminFeedbackSchema,
        body: change,
      }),
  },
}
