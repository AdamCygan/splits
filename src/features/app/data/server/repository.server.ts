import { inScope } from '#/server/db/scope'
import type { Scope } from '#/server/db/scope'
import { and, asc, eq } from 'drizzle-orm'

import { todayIn } from '#/shared/domain/dates'

import { database } from '#/server/db/client'

import * as schema from '#/server/db/schema'

import { currentUser } from '#/features/account/data/server/repository.server'

import { toEntry } from '#/features/time-entries/data/server/mappers.server'

import { toProject } from '#/features/projects/data/server/mappers.server'

import { toScaleStep } from '#/features/story-points/data/server/mappers.server'

import { readSettings } from '#/features/settings/data/server/repository.server'
import { getWorkspaceState } from '#/features/workspaces/data/server/repository.server'

import { toTaskType } from '#/features/task-types/data/server/mappers.server'

import { toTemplate } from '#/features/templates/data/server/mappers.server'

import { toUser } from '#/features/auth/data/server/mappers.server'

import {
  entriesOn,
  pausedOn,
} from '#/features/time-entries/data/server/repository.server'

export interface GetBootstrapProps {
  scope: Scope
}

export async function getBootstrap(props: GetBootstrapProps) {
  const { scope } = props

  const [user, settings, workspaces] = await Promise.all([
    currentUser({ userId: scope.userId }),
    readSettings({ transaction: database, scope }),
    getWorkspaceState({ scope }),
  ])
  const today = todayIn({ timeZone: settings.timezone })
  const [types, scale, projects, templates, entries, paused, [running]] =
    await Promise.all([
      database
        .select()
        .from(schema.taskTypes)
        .where(inScope({ table: schema.taskTypes, scope }))
        .orderBy(asc(schema.taskTypes.sortOrder)),
      database
        .select()
        .from(schema.storyPointScale)
        .where(inScope({ table: schema.storyPointScale, scope }))
        .orderBy(asc(schema.storyPointScale.points)),
      database
        .select()
        .from(schema.projects)
        .where(inScope({ table: schema.projects, scope }))
        .orderBy(asc(schema.projects.name)),
      database
        .select()
        .from(schema.quickTemplates)
        .where(inScope({ table: schema.quickTemplates, scope }))
        .orderBy(asc(schema.quickTemplates.sortOrder)),
      entriesOn({ transaction: database, scope, date: today }),
      pausedOn({ transaction: database, scope, date: today }),
      // Jeden timer na konto: może działać w innej przestrzeni niż bieżąca.
      database
        .select()
        .from(schema.timeEntries)
        .where(
          and(
            eq(schema.timeEntries.userId, scope.userId),
            eq(schema.timeEntries.running, true),
          ),
        ),
    ])
  const here = running?.workspaceId === scope.workspaceId

  const userValue = toUser({ userRow: user })
  const taskTypes = types.map(toTaskType)
  const scaleValue = scale.map(toScaleStep)
  const projectsValue = projects.map(toProject)
  const templatesValue = templates.map(toTemplate)
  const entriesValue = entries.map(toEntry)
  const pausedValue = paused.map(toEntry)
  const hasRunningAndHasHere = running && here

  const runningValue = hasRunningAndHasHere ? toEntry(running) : null
  const hasRunningAndNoHere = running && !here

  const runningElsewhere = hasRunningAndNoHere
    ? { workspaceId: running.workspaceId, entry: toEntry(running) }
    : null

  return {
    user: userValue,
    settings,
    workspaces,
    taskTypes,
    scale: scaleValue,
    projects: projectsValue,
    templates: templatesValue,
    today,
    entries: entriesValue,
    paused: pausedValue,
    running: runningValue,
    runningElsewhere,
  }
}
