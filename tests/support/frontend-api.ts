import { accountApi } from '#/features/account/data/client/api'
import { adminApi } from '#/features/admin/data/client/api'
import { appApi } from '#/features/app/data/client/api'
import { authApi } from '#/features/auth/data/client/api'
import { billingApi } from '#/features/billing/data/client/api'
import { breaksApi } from '#/features/breaks/data/client/api'
import { daysOffApi } from '#/features/days-off/data/client/api'
import { projectsApi } from '#/features/projects/data/client/api'
import { settingsApi } from '#/features/settings/data/client/api'
import { sprintsApi } from '#/features/sprints/data/client/api'
import { spScaleApi } from '#/features/story-points/data/client/api'
import { tagsApi } from '#/features/tags/data/client/api'
import { statusesApi } from '#/features/task-statuses/data/client/api'
import { taskTypesApi } from '#/features/task-types/data/client/api'
import { templatesApi } from '#/features/templates/data/client/api'
import { entriesApi } from '#/features/time-entries/data/client/api'

/** Klienci API wszystkich funkcji w jednym obiekcie (test kontraktu frontend ↔ serwer). */
export const frontendApi = {
  ...appApi,
  auth: authApi,
  account: accountApi,
  settings: settingsApi,
  spScale: spScaleApi,
  taskTypes: taskTypesApi,
  statuses: statusesApi,
  breaks: breaksApi,
  daysOff: daysOffApi,
  sprints: sprintsApi,
  projects: projectsApi,
  tags: tagsApi,
  entries: entriesApi,
  templates: templatesApi,
  billing: billingApi,
  admin: adminApi,
}
