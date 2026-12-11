import { inScope, owner } from '#/server/db/scope'
import type { Scope } from '#/server/db/scope'
import { and, asc, eq } from 'drizzle-orm'

import type { WorkBreak } from '#/features/breaks/data/dto'

import { nowTimeIn, todayIn } from '#/shared/domain/dates'

import {
  minutesBetween,
  EntryField,
} from '#/features/time-entries/domain/entries'

import { database } from '#/server/db/client'

import type { Tx } from '#/server/db/client'

import * as schema from '#/server/db/schema'

import { ApiError, conflict, invalid, notFound } from '#/server/http/errors'

import type { dateQuery } from '#/server/http/inputs'

import type { breakEndInput, breakInput } from './inputs.server'

import { toEntry } from '#/features/time-entries/data/server/mappers.server'
import { breakEndValues } from './break-end.server'

import {
  resumeEntry,
  stopRunning,
  userTimezone,
} from '#/features/time-entries/data/server/repository.server'

import type { z } from 'zod'
import { ErrorCode } from '#/shared/domain/error-code'
import { ErrorReason } from '#/shared/domain/error-reason'

export type Row = typeof schema.breaks.$inferSelect

export const toBreak = (row: Row): WorkBreak => ({
  id: row.id,
  workDate: row.workDate,
  startTime: row.startTime,
  endTime: row.endTime,
  durationMinutes: row.durationMinutes,
  running: row.running,
  startedAt: row.startedAt?.toISOString() ?? null,
  resumeEntryId: row.resumeEntryId,
})

export interface MineProps {
  scope: Scope
}

export const mine = (props: MineProps) => {
  const { scope } = props

  return inScope({ table: schema.breaks, scope })
}

export interface OwnBreakProps {
  transaction: Tx
  scope: Scope
  id: string
}

export async function ownBreak(props: OwnBreakProps) {
  const { transaction, scope, id } = props

  const [row] = await transaction
    .select()
    .from(schema.breaks)
    .where(and(mine({ scope }), eq(schema.breaks.id, id)))
    .for('update')
  if (!row) {
    throw notFound()
  }

  return row
}

export interface ListBreaksProps {
  scope: Scope
  date: z.infer<typeof dateQuery>['date']
}

/** Przerwy z dnia (?date=), od najwcześniejszej. */
export async function listBreaks(props: ListBreaksProps) {
  const { scope, date } = props

  const rows = await database
    .select()
    .from(schema.breaks)
    .where(and(mine({ scope }), eq(schema.breaks.workDate, date)))
    .orderBy(asc(schema.breaks.createdAt))

  return rows.map(toBreak)
}

export interface GetRunningBreakProps {
  scope: Scope
}

/** Trwająca przerwa albo null. */
export async function getRunningBreak(props: GetRunningBreakProps) {
  const { scope } = props

  const [row] = await database
    .select()
    .from(schema.breaks)
    .where(and(mine({ scope }), eq(schema.breaks.running, true)))

  const runningBreak = row ? toBreak(row) : null

  return runningBreak
}

export interface StartBreakProps {
  scope: Scope
}

/**
 * Start przerwy: działający timer zadania zostaje wstrzymany (jak „Wstrzymaj”), a przerwa
 * zapamiętuje je, żeby „Koniec przerwy” mogło je od razu wznowić.
 */
export async function startBreak(props: StartBreakProps) {
  const { scope } = props

  const result = await database.transaction(async (transaction) => {
    const [running] = await transaction
      .select()
      .from(schema.breaks)
      // Jedna trwająca przerwa na konto, niezależnie od przestrzeni.
      .where(
        and(
          eq(schema.breaks.userId, scope.userId),
          eq(schema.breaks.running, true),
        ),
      )
      .for('update')
    if (running) {
      throw new ApiError(ErrorReason.BreakRunning, ErrorCode.Conflict)
    }

    const timezone = await userTimezone({ transaction, scope })
    const paused = await stopRunning({ transaction, scope, timezone })
    const [started] = await transaction
      .insert(schema.breaks)
      .values({
        ...owner({ scope }),
        workDate: todayIn({ timeZone: timezone }),
        startTime: nowTimeIn({ timeZone: timezone }),
        running: true,
        startedAt: new Date(),
        resumeEntryId: paused?.id ?? null,
      })
      .returning()

    return { started: started!, paused }
  })

  const breakValue = toBreak(result.started)
  const pausedValue = result.paused ? toEntry(result.paused) : null

  return {
    break: breakValue,
    paused: pausedValue,
  }
}

export interface EndBreakProps {
  scope: Scope
  id: string
  resume: z.infer<typeof breakEndInput>['resume']
}

/** Koniec przerwy: czas liczony od startu (co najmniej minuta); opcjonalnie wznawia zadanie. */
export async function endBreak(props: EndBreakProps) {
  const { scope, id, resume } = props

  const result = await database.transaction(async (transaction) => {
    const row = await ownBreak({ transaction, scope, id })
    if (!row.running) {
      return { ended: row, resumed: null }
    }

    const timezone = await userTimezone({ transaction, scope })
    const [ended] = await transaction
      .update(schema.breaks)
      .set(breakEndValues({ row, timezone }))
      .where(eq(schema.breaks.id, row.id))
      .returning()
    const resumeEntryId = row.resumeEntryId
    const hasResumeAndHasResumeEntryId = resume && resumeEntryId

    const resumed = hasResumeAndHasResumeEntryId
      ? (
          await resumeEntry({
            transaction,
            account: scope,
            id: resumeEntryId,
          })
        ).started
      : null

    return { ended: ended!, resumed }
  })

  const breakValue = toBreak(result.ended)
  const resumedValue = result.resumed ? toEntry(result.resumed) : null

  return {
    break: breakValue,
    resumed: resumedValue,
  }
}

interface BreakMinutesProps {
  input: z.infer<typeof breakInput>
}

/** Przerwa dopisana po fakcie (czas trwania albo godziny od–do). */
/** Minuty przerwy z formularza: godziny od–do mają pierwszeństwo przed czasem trwania. */
function breakMinutes(props: BreakMinutesProps) {
  const { input } = props

  const hasTimes = input.startTime || input.endTime
  if (!hasTimes) {
    return input.durationMinutes
  }

  const endTime = input.endTime
  const startTime = input.startTime
  const hasStartTimeAndHasEndTime = startTime && endTime

  const between = hasStartTimeAndHasEndTime
    ? minutesBetween({ start: startTime, end: endTime })
    : null
  const isInvalidSpan = between === null || between < 1
  if (isInvalidSpan) {
    throw invalid({ field: 'endTime' })
  }

  return between
}

interface AssertNotFutureProps {
  transaction: Tx
  scope: Scope
  workDate: string
}

async function assertNotFuture(props: AssertNotFutureProps) {
  const { transaction, scope, workDate } = props

  const timezone = await userTimezone({ transaction, scope })
  const isFutureDate = workDate > todayIn({ timeZone: timezone })
  if (isFutureDate) {
    throw invalid({ field: EntryField.WorkDate })
  }
}

export interface AddBreakProps {
  scope: Scope
  input: z.infer<typeof breakInput>
}

export async function addBreak(props: AddBreakProps) {
  const { scope, input } = props

  const row = await database.transaction(async (transaction) => {
    await assertNotFuture({ transaction, scope, workDate: input.workDate })
    const [created] = await transaction
      .insert(schema.breaks)
      .values({
        ...owner({ scope }),
        workDate: input.workDate,
        startTime: input.startTime,
        endTime: input.endTime,
        durationMinutes: breakMinutes({ input }),
      })
      .returning()

    return created!
  })

  return toBreak(row)
}

export interface UpdateBreakProps {
  scope: Scope
  id: string
  input: z.infer<typeof breakInput>
}

/** Poprawka zapisanej przerwy (godziny albo czas trwania); trwającą najpierw trzeba zakończyć. */
export async function updateBreak(props: UpdateBreakProps) {
  const { scope, id, input } = props

  const row = await database.transaction(async (transaction) => {
    const current = await ownBreak({ transaction, scope, id })
    const isRunning = current.running
    if (isRunning) {
      throw conflict({ reason: ErrorReason.BreakRunning })
    }

    await assertNotFuture({ transaction, scope, workDate: input.workDate })
    const [updated] = await transaction
      .update(schema.breaks)
      .set({
        workDate: input.workDate,
        startTime: input.startTime,
        endTime: input.endTime,
        durationMinutes: breakMinutes({ input }),
      })
      .where(eq(schema.breaks.id, current.id))
      .returning()

    return updated!
  })

  return toBreak(row)
}

export interface RemoveBreakProps {
  scope: Scope
  id: string
}

export async function removeBreak(props: RemoveBreakProps) {
  const { scope, id } = props

  await database.transaction(async (transaction) => {
    const row = await ownBreak({ transaction, scope, id })

    await transaction.delete(schema.breaks).where(eq(schema.breaks.id, row.id))
  })

  return
}
