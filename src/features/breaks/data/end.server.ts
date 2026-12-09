import { and, eq } from 'drizzle-orm'
import { nowTimeIn, todayIn } from '#/shared/domain/dates'
import type { Tx } from '#/server/db/client'
import * as schema from '#/server/db/schema'

type BreakRow = typeof schema.breaks.$inferSelect

/** Wartości zakończenia przerwy: czas od startu (co najmniej minuta, najwyżej doba). */
export function breakEndValues(row: BreakRow, timezone: string) {
  const startedAt = row.startedAt?.getTime() ?? Date.now()
  const minutes = Math.min(
    1440,
    Math.max(1, Math.round((Date.now() - startedAt) / 60_000)),
  )
  const isSameDay = row.workDate === todayIn(timezone)

  return {
    running: false,
    durationMinutes: minutes,
    // Przerwa przez północ: zostaje sam czas trwania w dniu startu.
    startTime: isSameDay ? row.startTime : null,
    endTime: isSameDay ? nowTimeIn(timezone) : null,
  }
}

/**
 * Start pracy kończy trwającą przerwę konta (w każdej przestrzeni): kto włącza timer,
 * już nie odpoczywa. Zwraca zakończoną przerwę albo null.
 */
export async function endRunningBreak(
  transaction: Tx,
  userId: string,
  timezone: string,
): Promise<BreakRow | null> {
  const [running] = await transaction
    .select()
    .from(schema.breaks)
    .where(
      and(eq(schema.breaks.userId, userId), eq(schema.breaks.running, true)),
    )
    .for('update')
  if (!running) {
    return null
  }

  const [ended] = await transaction
    .update(schema.breaks)
    .set(breakEndValues(running, timezone))
    .where(eq(schema.breaks.id, running.id))
    .returning()

  return ended ?? null
}
