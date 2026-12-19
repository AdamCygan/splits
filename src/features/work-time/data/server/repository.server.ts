import { and, asc, eq } from 'drizzle-orm'
import type { z } from 'zod'
import type { WorkSession } from '#/features/work-time/data/dto'
import {
  minutesBetween,
  EntryField,
} from '#/features/time-entries/domain/entries'
import { userTimezone } from '#/features/time-entries/data/server/repository.server'
import { database } from '#/server/db/client'
import type { Tx } from '#/server/db/client'
import { inScope, owner } from '#/server/db/scope'
import type { Scope } from '#/server/db/scope'
import * as schema from '#/server/db/schema'
import { conflict, invalid, notFound } from '#/server/http/errors'
import { nowTimeIn, todayIn } from '#/shared/domain/dates'
import { ErrorReason } from '#/shared/domain/error-reason'
import type { workSessionInput } from './inputs.server'

export type WorkSessionRow = typeof schema.workSessions.$inferSelect

/** Ostatnia minuta dnia: sesja przez północ kończy się w dniu startu. */
const LAST_MINUTE = '23:59'

export const toWorkSession = (row: WorkSessionRow): WorkSession => {
  const startedAt = row.startedAt?.toISOString() ?? null

  return {
    id: row.id,
    kind: row.kind,
    workDate: row.workDate,
    startTime: row.startTime,
    endTime: row.endTime,
    running: row.running,
    startedAt,
  }
}

interface MineProps {
  scope: Scope
}

const mine = (props: MineProps) => {
  const { scope } = props

  return inScope({ table: schema.workSessions, scope })
}

interface OwnSessionProps {
  transaction: Tx
  scope: Scope
  id: string
}

async function ownSession(props: OwnSessionProps) {
  const { transaction, scope, id } = props

  const [row] = await transaction
    .select()
    .from(schema.workSessions)
    .where(and(mine({ scope }), eq(schema.workSessions.id, id)))
    .for('update')
  if (!row) {
    throw notFound()
  }

  return row
}

export interface ListWorkSessionsProps {
  scope: Scope
  date: string
}

/** Czas pracy z dnia, od najwcześniejszego startu. */
export async function listWorkSessions(props: ListWorkSessionsProps) {
  const { scope, date } = props

  const rows = await database
    .select()
    .from(schema.workSessions)
    .where(and(mine({ scope }), eq(schema.workSessions.workDate, date)))
    .orderBy(asc(schema.workSessions.startTime))

  return rows.map(toWorkSession)
}

export interface RunningWorkSessionProps {
  scope: Scope
}

/** Trwający czas pracy w tej przestrzeni albo null. */
export async function getRunningWorkSession(props: RunningWorkSessionProps) {
  const { scope } = props

  const [row] = await database
    .select()
    .from(schema.workSessions)
    .where(and(mine({ scope }), eq(schema.workSessions.running, true)))

  const running = row ? toWorkSession(row) : null

  return running
}

export interface StartWorkSessionProps {
  scope: Scope
}

/** „Zacznij pracę”: sesja od teraz. Najwyżej jedna trwająca na konto (w każdej przestrzeni). */
export async function startWorkSession(props: StartWorkSessionProps) {
  const { scope } = props

  const row = await database.transaction(async (transaction) => {
    const [running] = await transaction
      .select({ id: schema.workSessions.id })
      .from(schema.workSessions)
      .where(
        and(
          eq(schema.workSessions.userId, scope.userId),
          eq(schema.workSessions.running, true),
        ),
      )
      .for('update')
    if (running) {
      throw conflict({ reason: ErrorReason.WorkSessionRunning })
    }

    const timezone = await userTimezone({ transaction, scope })
    const [started] = await transaction
      .insert(schema.workSessions)
      .values({
        ...owner({ scope }),
        workDate: todayIn({ timeZone: timezone }),
        startTime: nowTimeIn({ timeZone: timezone }),
        running: true,
        startedAt: new Date(),
      })
      .returning()

    return started!
  })

  return toWorkSession(row)
}

export interface EndWorkSessionProps {
  scope: Scope
  id: string
}

/**
 * „Zakończ pracę”: koniec teraz. Sesja zaczęta wczoraj (zapomniany przycisk) kończy się
 * o 23:59 dnia startu; godziny można potem poprawić.
 */
export async function endWorkSession(props: EndWorkSessionProps) {
  const { scope, id } = props

  const row = await database.transaction(async (transaction) => {
    const current = await ownSession({ transaction, scope, id })
    if (!current.running) {
      return current
    }

    const timezone = await userTimezone({ transaction, scope })
    const isSameDay = current.workDate === todayIn({ timeZone: timezone })
    const now = nowTimeIn({ timeZone: timezone })
    const endsAfterStart = now > current.startTime
    const sameDayEnd = endsAfterStart ? now : current.startTime
    const endTime = isSameDay ? sameDayEnd : LAST_MINUTE
    const [ended] = await transaction
      .update(schema.workSessions)
      .set({ running: false, endTime })
      .where(eq(schema.workSessions.id, current.id))
      .returning()

    return ended!
  })

  return toWorkSession(row)
}

interface CheckedInputProps {
  transaction: Tx
  scope: Scope
  input: z.infer<typeof workSessionInput>
}

/** Godziny od–do (koniec po starcie) i dzień nie z przyszłości. */
async function checkInput(props: CheckedInputProps) {
  const { transaction, scope, input } = props

  const minutes = minutesBetween({
    start: input.startTime,
    end: input.endTime,
  })
  const isInvalidSpan = minutes === null
  if (isInvalidSpan) {
    throw invalid({ field: 'endTime' })
  }

  const timezone = await userTimezone({ transaction, scope })
  const isFutureDate = input.workDate > todayIn({ timeZone: timezone })
  if (isFutureDate) {
    throw invalid({ field: EntryField.WorkDate })
  }
}

export interface AddWorkSessionProps {
  scope: Scope
  input: z.infer<typeof workSessionInput>
}

/** Czas pracy dopisany po fakcie (np. zapomniany przycisk rano). */
export async function addWorkSession(props: AddWorkSessionProps) {
  const { scope, input } = props

  const row = await database.transaction(async (transaction) => {
    await checkInput({ transaction, scope, input })
    const [created] = await transaction
      .insert(schema.workSessions)
      .values({
        ...owner({ scope }),
        kind: input.kind,
        workDate: input.workDate,
        startTime: input.startTime,
        endTime: input.endTime,
      })
      .returning()

    return created!
  })

  return toWorkSession(row)
}

export interface UpdateWorkSessionProps {
  scope: Scope
  id: string
  input: z.infer<typeof workSessionInput>
}

/** Poprawka godzin; trwający czas pracy najpierw trzeba zakończyć. */
export async function updateWorkSession(props: UpdateWorkSessionProps) {
  const { scope, id, input } = props

  const row = await database.transaction(async (transaction) => {
    const current = await ownSession({ transaction, scope, id })
    if (current.running) {
      throw conflict({ reason: ErrorReason.WorkSessionRunning })
    }

    await checkInput({ transaction, scope, input })
    const [updated] = await transaction
      .update(schema.workSessions)
      .set({
        kind: input.kind,
        workDate: input.workDate,
        startTime: input.startTime,
        endTime: input.endTime,
      })
      .where(eq(schema.workSessions.id, current.id))
      .returning()

    return updated!
  })

  return toWorkSession(row)
}

export interface RemoveWorkSessionProps {
  scope: Scope
  id: string
}

export async function removeWorkSession(props: RemoveWorkSessionProps) {
  const { scope, id } = props

  await database.transaction(async (transaction) => {
    const row = await ownSession({ transaction, scope, id })

    await transaction
      .delete(schema.workSessions)
      .where(eq(schema.workSessions.id, row.id))
  })
}
