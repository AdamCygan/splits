import { inScope, owner } from '#/server/db/scope'
import type { Scope } from '#/server/db/scope'
import {
  and,
  asc,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNull,
  lte,
  or,
  sql,
} from 'drizzle-orm'

import type {
  TimeEntryInput,
  InterruptedTask,
} from '#/features/time-entries/data/dto'

import { endRunningBreak } from '#/features/breaks/data/server/break-end.server'
import { addDays, nowTimeIn, todayIn } from '#/shared/domain/dates'

import {
  interruptionOf,
  isFutureStart,
  startedAtFor,
  stoppedValues,
  trimNeighbours,
  validateEntry,
  EntryField,
} from '#/features/time-entries/domain/entries'
import type { TrimmedNeighbour } from '#/features/time-entries/domain/entries'

import { spForType, taskGroupKey } from '#/features/reports/domain/report'

import {
  UNFINISHED_LOOKBACK_DAYS,
  unfinishedTasks,
} from '#/features/time-entries/domain/unfinished'

import {
  groupSearchResults,
  likePattern,
  rankSearchResults,
  searchWords,
} from '#/features/tasks/domain/task-search'

import { FREE_LIMITS, hasProAccess } from '#/features/billing/domain/plans'

import { database } from '#/server/db/client'

import type { Tx } from '#/server/db/client'

import * as schema from '#/server/db/schema'

import { ApiError, invalid, notFound } from '#/server/http/errors'

import type {
  entryInput,
  taskRefInput,
  taskUpdateInput,
  taskDeleteInput,
  taskFinishInput,
} from './inputs.server'

import { ownProject } from '#/features/projects/data/server/repository.server'

import { ownTaskType } from '#/features/task-types/data/server/repository.server'

import { toEntry } from './mappers.server'

import type { z } from 'zod'
import { ErrorCode } from '#/shared/domain/error-code'
import { FieldRequirement } from '#/features/task-types/domain/work-types'
import { ErrorReason } from '#/shared/domain/error-reason'

export type Row = typeof schema.timeEntries.$inferSelect

export interface TaskRef {
  link: string | null
  taskTypeId: string
  title: string
}

export interface UserTimezoneProps {
  transaction: Tx
  scope: Pick<Scope, 'userId'>
}

export async function userTimezone(props: UserTimezoneProps) {
  const { transaction, scope } = props

  const [userSetting] = await transaction
    .select({ timezone: schema.userSettings.timezone })
    .from(schema.userSettings)
    .where(eq(schema.userSettings.userId, scope.userId))

  return userSetting?.timezone ?? 'UTC'
}

export interface CleanProps {
  input: TimeEntryInput
}

/** Puste teksty zapisujemy jako null. */
export const clean = (props: CleanProps) => {
  const { input } = props

  const trimmedEndNote = input.note?.trimEnd() ?? ''
  const hasNote = trimmedEndNote.trim() !== ''

  const note = hasNote ? trimmedEndNote : null
  const noOvertimeMinutes = input.overtimeMinutes === null

  const overtimeNote = noOvertimeMinutes
    ? null
    : (input.overtimeNote?.trim() ?? null)
  const noExtension = (input.extensionMinutes ?? null) === null

  const extensionNote = noExtension
    ? null
    : (input.extensionNote?.trim() ?? null)

  const title = input.title.trim()
  const linkValue = input.link?.trim() || null
  const estimateMinutesValue = input.estimateMinutes ?? null
  const extensionMinutes = input.extensionMinutes ?? null

  return {
    ...input,
    title,
    link: linkValue,
    note: note,
    overtimeMinutes: input.overtimeMinutes,
    overtimeNote,
    estimateMinutes: estimateMinutesValue,
    extensionMinutes,
    extensionNote,
  }
}

export interface CheckProps {
  transaction: Tx
  scope: Scope
  input: TimeEntryInput
  timezone: string
}

/** Te same reguły co formularz (validateEntry) plus własność typu i projektu. */
export async function check(props: CheckProps) {
  const { transaction, scope, input, timezone } = props

  const type = await ownTaskType({ transaction, scope, id: input.taskTypeId })
  if (!type) {
    throw new ApiError(
      ErrorReason.TypeUnknown,
      ErrorCode.Validation,
      'taskTypeId',
    )
  }

  const isForeignProject =
    input.projectId &&
    !(await ownProject({ transaction, scope, id: input.projectId }))
  if (isForeignProject) {
    throw invalid({ field: 'projectId' })
  }

  const issue = validateEntry({ input, type })[0]
  if (issue) {
    throw invalid({ field: issue.field })
  }

  // Wpisy dopisuje się za dziś i za dni, które minęły; przyszłość nie ma jeszcze przepracowanego czasu.
  const isFutureDate = input.workDate > todayIn({ timeZone: timezone })
  if (isFutureDate) {
    throw invalid({ field: EntryField.WorkDate })
  }

  const startsInFuture =
    input.running &&
    input.startTime &&
    isFutureStart({
      startTime: input.startTime,
      nowTime: nowTimeIn({ timeZone: timezone }),
    })
  if (startsInFuture) {
    throw invalid({ field: EntryField.Time })
  }
}

export interface MineProps {
  scope: Scope
}

export const mine = (props: MineProps) => {
  const { scope } = props

  return inScope({ table: schema.timeEntries, scope })
}

export interface CheckNewEntryDateProps {
  transaction: Tx
  scope: Scope
  input: TimeEntryInput
  timezone: string
}

/**
 * Nowy wpis: timer działa tylko dziś, a plan Free dopisuje wpisy z ostatnich dni z FREE_LIMITS
 * (tyle historii widać w raportach Free). Edycja starszych wpisów zostaje możliwa.
 */
export async function checkNewEntryDate(props: CheckNewEntryDateProps) {
  const { transaction, scope, input, timezone } = props

  const today = todayIn({ timeZone: timezone })
  const runsOnOtherDay = input.running && input.workDate !== today
  if (runsOnOtherDay) {
    throw invalid({ field: EntryField.WorkDate })
  }

  const oldest = addDays({ value: today, days: -(FREE_LIMITS.historyDays - 1) })
  const isWithinHistory = input.workDate >= oldest
  if (isWithinHistory) {
    return
  }

  const [user] = await transaction
    .select({ plan: schema.users.plan, roles: schema.users.roles })
    .from(schema.users)
    .where(eq(schema.users.id, scope.userId))
  const isFreePlan = !hasProAccess({ user })
  if (isFreePlan) {
    throw new ApiError(
      ErrorReason.PlanLimitHistory,
      ErrorCode.Forbidden,
      'workDate',
    )
  }
}

export interface SameTaskAsProps {
  ref: TaskRef
}

/** Wpisy tego samego zadania — to samo co sameTask(): ten sam link, a bez linku typ i tytuł. */
export function sameTaskAs(props: SameTaskAsProps) {
  const { ref } = props

  const link = ref.link?.trim()

  const linkFilter = link
    ? eq(schema.timeEntries.link, link)
    : and(
        isNull(schema.timeEntries.link),
        eq(schema.timeEntries.taskTypeId, ref.taskTypeId),
        eq(
          sql`lower(trim(${schema.timeEntries.title}))`,
          ref.title.trim().toLowerCase(),
        ),
      )

  return linkFilter
}

export interface StopRunningProps {
  transaction: Tx
  scope: Scope
  timezone: string
  exceptId?: string
}

/**
 * Zatrzymuje działający timer (poza `exceptId`); w bazie pilnuje tego unikalny indeks.
 * Start innego zadania przerywa bieżące, więc zostaje ono wstrzymane i czeka na „Wznów”.
 */
export async function stopRunning(props: StopRunningProps) {
  const { transaction, scope, timezone, exceptId } = props

  const [running] = await transaction
    .select()
    .from(schema.timeEntries)
    // Jeden timer na konto: start w jednej przestrzeni wstrzymuje zadanie z innej.
    .where(
      and(
        eq(schema.timeEntries.userId, scope.userId),
        eq(schema.timeEntries.running, true),
      ),
    )
    .for('update')
  const isFree = !running || running.id === exceptId
  if (isFree) {
    return null
  }

  return stop({ transaction, entry: running, timezone, paused: true })
}

export interface StopProps {
  transaction: Tx
  entry: Row
  timezone: string
  paused?: boolean
}

export async function stop(props: StopProps) {
  const { transaction, entry, timezone, paused = false } = props

  const values = stoppedValues({
    entry: { ...entry, startedAt: entry.startedAt?.toISOString() ?? null },
    today: todayIn({ timeZone: timezone }),
    nowTime: nowTimeIn({ timeZone: timezone }),
  })
  const [stopped] = await transaction
    .update(schema.timeEntries)
    .set({ ...values, startedAt: entry.startedAt, paused })
    .where(eq(schema.timeEntries.id, entry.id))
    .returning()

  return stopped!
}

export interface SetFinishedProps {
  transaction: Tx
  scope: Scope
  ref: TaskRef
  finished: boolean
}

/** Oznacza zadanie (wszystkie sesje) jako zakończone albo otwiera je z powrotem. */
export async function setFinished(props: SetFinishedProps) {
  const { transaction, scope, ref, finished } = props

  const finishedAt = finished ? new Date() : null

  const rows = await transaction
    .update(schema.timeEntries)
    .set({ finishedAt })
    .where(and(mine({ scope }), sameTaskAs({ ref })))
    .returning({ id: schema.timeEntries.id })
  if (finished) {
    await clearPaused({ transaction, scope, ref })
  }

  return rows.length
}

export interface ClearPausedProps {
  transaction: Tx
  scope: Scope
  ref: TaskRef
}

/** Zadanie znowu ruszyło albo jest skończone: znika z listy wstrzymanych. */
export async function clearPaused(props: ClearPausedProps) {
  const { transaction, scope, ref } = props

  await transaction
    .update(schema.timeEntries)
    .set({ paused: false })
    .where(
      and(
        mine({ scope }),
        eq(schema.timeEntries.paused, true),
        sameTaskAs({ ref }),
      ),
    )
}

export interface TimerStartProps {
  input: TimeEntryInput
  previous: Row | null
  timezone: string
}

/** Godzina startu bez zmian = ten sam moment; nowa godzina = przeliczamy od „teraz”. */
export function timerStart(props: TimerStartProps) {
  const { input, previous, timezone } = props

  const { startTime } = input
  const isNotTimer = !input.running || !startTime
  if (isNotTimer) {
    return null
  }

  const isSameTimer = previous?.running && previous.startTime === startTime
  if (isSameTimer) {
    return previous.startedAt
  }

  return new Date(
    startedAtFor({ startTime, nowTime: nowTimeIn({ timeZone: timezone }) }),
  )
}

export interface OwnEntryProps {
  transaction: Tx
  scope: Scope
  id: string
}

export async function ownEntry(props: OwnEntryProps) {
  const { transaction, scope, id } = props

  const [entry] = await transaction
    .select()
    .from(schema.timeEntries)
    .where(and(eq(schema.timeEntries.id, id), mine({ scope })))
    .for('update')
  if (!entry) {
    throw notFound()
  }

  return entry
}

export interface StartTimerProps {
  transaction: Tx
  scope: Scope
  input: TimeEntryInput
  timezone: string
}

/** Nowy działający wpis; poprzedni timer zostaje wstrzymany, a to zadanie znika z wstrzymanych. */
export async function startTimer(props: StartTimerProps) {
  const { transaction, scope, input, timezone } = props

  await check({ transaction, scope, input, timezone })
  await checkNewEntryDate({ transaction, scope, input, timezone })
  const stopped = await stopRunning({ transaction, scope, timezone })

  // Timer włączony w trakcie przerwy kończy ją: przerwa nie liczy się dalej obok pracy.
  await endRunningBreak({ transaction, userId: scope.userId, timezone })
  const values = clean({ input })

  await clearPaused({ transaction, scope, ref: values })
  // Nowa sesja = praca trwa dalej, więc zakończone zadanie znów jest w toku.
  await setFinished({ transaction, scope, ref: values, finished: false })
  const [started] = await transaction
    .insert(schema.timeEntries)
    .values({
      ...values,
      ...owner({ scope }),
      startedAt: timerStart({ input, previous: null, timezone }),
    })
    .returning()

  return { started: started!, stopped }
}

export interface TimerRows {
  started: Row
  stopped: Row | null
}

export interface TimerResultProps {
  timerRows: TimerRows
}

export const timerResult = (props: TimerResultProps) => {
  const { timerRows } = props

  const stopped = timerRows.stopped ? toEntry(timerRows.stopped) : null

  const started = toEntry(timerRows.started)

  return {
    started,
    stopped: stopped,
  }
}

export interface EntriesOnProps {
  transaction: Tx
  scope: Scope
  date: string
}

/** Wpisy z jednego dnia, najnowsze najpierw (świeży wpis jest na górze listy). */
export const entriesOn = (props: EntriesOnProps) => {
  const { transaction, scope, date } = props

  return transaction
    .select()
    .from(schema.timeEntries)
    .where(and(mine({ scope }), eq(schema.timeEntries.workDate, date)))
    .orderBy(desc(schema.timeEntries.createdAt))
}

export interface PausedOnProps {
  transaction: Tx
  scope: Scope
  date: string
}

/** Wstrzymane danego dnia: jedna pozycja na zadanie, najświeższe najpierw, najwyżej 5. */
export async function pausedOn(props: PausedOnProps) {
  const { transaction, scope, date } = props

  const rows = await transaction
    .select()
    .from(schema.timeEntries)
    .where(
      and(
        mine({ scope }),
        eq(schema.timeEntries.paused, true),
        eq(schema.timeEntries.running, false),
        eq(schema.timeEntries.workDate, date),
      ),
    )
    .orderBy(desc(schema.timeEntries.updatedAt))
  const seen = new Set<string>()

  return rows
    .filter((row) => {
      const key = taskGroupKey({ entry: row })
      const isDuplicate = seen.has(key)
      if (isDuplicate) {
        return false
      }

      seen.add(key)

      return true
    })
    .slice(0, 5)
}

export interface ResumeEntryProps {
  transaction: Tx
  account: Scope
  id: string
}

/**
 * Wznów: nowa sesja (nowy odcinek czasu) z tym samym tytułem, linkiem, typem, projektem i SP.
 * Działający timer innego zadania zostaje wstrzymany. Używa tego też koniec przerwy.
 */
export async function resumeEntry(props: ResumeEntryProps) {
  const { transaction, account, id } = props

  // Koniec przerwy może wznowić zadanie z innej przestrzeni: liczy się przestrzeń wpisu.
  const [found] = await transaction
    .select({ workspaceId: schema.timeEntries.workspaceId })
    .from(schema.timeEntries)
    .where(
      and(
        eq(schema.timeEntries.id, id),
        eq(schema.timeEntries.userId, account.userId),
      ),
    )
  if (!found) {
    throw notFound()
  }

  const scope = { userId: account.userId, workspaceId: found.workspaceId }
  const entry = await ownEntry({ transaction, scope, id })
  if (entry.running) {
    return { started: entry, stopped: null }
  }

  const timezone = await userTimezone({ transaction, scope })
  const type = await ownTaskType({ transaction, scope, id: entry.taskTypeId })

  return startTimer({
    transaction,
    scope,
    input: {
      taskTypeId: entry.taskTypeId,
      projectId: entry.projectId,
      title: entry.title,
      link: entry.link,
      storyPoints: spForType({ type, value: entry.storyPoints }),
      workDate: todayIn({ timeZone: timezone }),
      startTime: nowTimeIn({ timeZone: timezone }),
      endTime: null,
      durationMinutes: 0,
      note: null,
      // Nowa sesja zaczyna bez nadgodzin; oznaczysz je po zatrzymaniu.
      overtimeMinutes: null,
      overtimeNote: null,
      // Estymata należy do zadania: nowa sesja ją zachowuje.
      estimateMinutes: entry.estimateMinutes,
      extensionMinutes: null,
      extensionNote: null,
      running: true,
    },
    timezone,
  })
}

export interface GetRunningEntryProps {
  scope: Scope
}

export async function getRunningEntry(props: GetRunningEntryProps) {
  const { scope } = props

  const [row] = await database
    .select()
    .from(schema.timeEntries)
    .where(and(mine({ scope }), eq(schema.timeEntries.running, true)))

  const runningEntry = row ? toEntry(row) : null

  return runningEntry
}

export interface GetPausedTodayProps {
  scope: Scope
}

/** Wstrzymane dziś zadania (jedna pozycja na zadanie, najświeższe najpierw, najwyżej 5). */
export async function getPausedToday(props: GetPausedTodayProps) {
  const { scope } = props

  const today = todayIn({
    timeZone: await userTimezone({ transaction: database, scope }),
  })

  return (await pausedOn({ transaction: database, scope, date: today })).map(
    toEntry,
  )
}

export interface SearchAllProps {
  scope: Scope
  query: string
}

/**
 * Wyszukiwarka palety poleceń: cała historia, tytuł, link i notatki (także nadgodzin
 * i przedłużeń), każde słowo osobno. Filtr w SQL (ILIKE po kolumnach użytkownika),
 * ranking i fragment notatki w domenie.
 */
export async function searchAll(props: SearchAllProps) {
  const { scope, query } = props

  const words = searchWords({ query }).filter(
    (searchWord) => searchWord.length >= 2,
  )
  const hasNoWords = words.length === 0
  if (hasNoWords) {
    return []
  }

  const anyField = (word: string) => {
    const pattern = likePattern({ query: word })

    return or(
      ilike(schema.timeEntries.title, pattern),
      ilike(schema.timeEntries.link, pattern),
      ilike(schema.timeEntries.note, pattern),
      ilike(schema.timeEntries.overtimeNote, pattern),
      ilike(schema.timeEntries.extensionNote, pattern),
    )
  }

  // Sesje, w których występuje którekolwiek słowo; pełne dopasowanie (wszystkie słowa
  // w obrębie zadania, także rozłożone na kilka sesji) sprawdza domena.
  const hits = await database
    .select({
      title: schema.timeEntries.title,
      link: schema.timeEntries.link,
      taskTypeId: schema.timeEntries.taskTypeId,
    })
    .from(schema.timeEntries)
    .where(and(mine({ scope }), or(...words.map(anyField))))
    .orderBy(desc(schema.timeEntries.workDate))
    .limit(400)
  const hasNoHits = hits.length === 0
  if (hasNoHits) {
    return []
  }

  // Wszystkie sesje trafionych zadań (po tytule albo linku), żeby policzyć czas i sesje.
  const titles = [...new Set(hits.map((hit) => hit.title))].slice(0, 100)
  const links = [
    ...new Set(
      hits.flatMap((hit) => {
        const hitLinks = hit.link ? [hit.link] : []

        return hitLinks
      }),
    ),
  ].slice(0, 100)
  const lengthFilter = links.length
    ? or(
        inArray(schema.timeEntries.title, titles),
        inArray(schema.timeEntries.link, links),
      )
    : inArray(schema.timeEntries.title, titles)

  const rows = await database
    .select()
    .from(schema.timeEntries)
    .where(and(mine({ scope }), lengthFilter))
    .orderBy(
      desc(schema.timeEntries.workDate),
      desc(schema.timeEntries.createdAt),
    )
    .limit(2000)

  return rankSearchResults({ entries: rows.map(toEntry), query })
}

export interface SearchTasksProps {
  scope: Scope
  pattern: string
}

/** Wyszukiwarka zadań (także zakończonych) po tytule albo linku, do kontynuacji pracy. */
export async function searchTasks(props: SearchTasksProps) {
  const { scope, pattern } = props

  const rows = await database
    .select()
    .from(schema.timeEntries)
    .where(
      and(
        mine({ scope }),
        or(
          ilike(schema.timeEntries.title, pattern),
          ilike(schema.timeEntries.link, pattern),
        ),
      ),
    )
    .orderBy(
      desc(schema.timeEntries.workDate),
      desc(schema.timeEntries.createdAt),
    )
    .limit(500)

  return groupSearchResults({ entries: rows.map(toEntry) })
}

export interface GetUnfinishedTasksProps {
  scope: Scope
}

export async function getUnfinishedTasks(props: GetUnfinishedTasksProps) {
  const { scope } = props

  const today = todayIn({
    timeZone: await userTimezone({ transaction: database, scope }),
  })
  const recent = await database
    .selectDistinct({
      link: schema.timeEntries.link,
      title: schema.timeEntries.title,
      taskTypeId: schema.timeEntries.taskTypeId,
    })
    .from(schema.timeEntries)
    .where(
      and(
        mine({ scope }),
        gte(
          schema.timeEntries.workDate,
          addDays({ value: today, days: -UNFINISHED_LOOKBACK_DAYS }),
        ),
      ),
    )
  const hasNoRecent = recent.length === 0
  if (hasNoRecent) {
    return []
  }

  // Całe zadania (także sesje sprzed okna), żeby suma czasu i znacznik „zakończone” były pełne.
  const rows = await database
    .select()
    .from(schema.timeEntries)
    .where(
      and(
        mine({ scope }),
        sql`(${sql.join(
          recent.map(
            (recentEntry) => sql`(${sameTaskAs({ ref: recentEntry })})`,
          ),
          sql` or `,
        )})`,
      ),
    )
  const types = await database
    .select({ id: schema.taskTypes.id, kind: schema.taskTypes.kind })
    .from(schema.taskTypes)
    .where(inScope({ table: schema.taskTypes, scope }))
  const kinds = new Map(types.map((type) => [type.id, type.kind]))

  return unfinishedTasks({
    entries: rows.map(toEntry),
    today,
    kindOf: (id) => kinds.get(id),
  })
}

export interface FinishTaskProps {
  scope: Scope
  input: z.infer<typeof taskFinishInput>
}

/** Zadanie zakończone (`finished: true`) albo z powrotem w toku. */
export async function finishTask(props: FinishTaskProps) {
  const { scope, input } = props

  const updated = await database.transaction((transaction) =>
    setFinished({
      transaction,
      scope,
      ref: input.ref,
      finished: input.finished,
    }),
  )
  const isNotFound = updated === 0
  if (isNotFound) {
    throw notFound()
  }

  return { updated }
}

export interface GetTaskSessionsProps {
  scope: Scope
  ref: z.infer<typeof taskRefInput>
}

export async function getTaskSessions(props: GetTaskSessionsProps) {
  const { scope, ref } = props

  const rows = await database
    .select()
    .from(schema.timeEntries)
    .where(
      and(
        mine({ scope }),
        eq(schema.timeEntries.running, false),
        sameTaskAs({ ref: { ...ref, link: ref.link ?? null } }),
      ),
    )
    .orderBy(
      asc(schema.timeEntries.workDate),
      asc(schema.timeEntries.createdAt),
    )

  return rows.map(toEntry)
}

interface PauseRunningForProps {
  transaction: Tx
  scope: Scope
  input: TimeEntryInput
  timezone: string
}

/**
 * Wpis z godzinami w trakcie działającego timera. Spotkanie już zakończone (8:30–8:40 dopisane
 * o 9:00): sesja kończy się o 8:30, a od 8:40 liczy dalej nowa sesja tego samego zadania.
 * Spotkanie trwające (daily kliknięte o 9:30): zadanie zostaje wstrzymane od początku spotkania.
 * Konto ma jeden timer, więc dotyczy to też timera z innej przestrzeni.
 */
async function pauseRunningFor(
  props: PauseRunningForProps,
): Promise<InterruptedTask | null> {
  const { transaction, scope, input, timezone } = props

  const [running] = await transaction
    .select()
    .from(schema.timeEntries)
    .where(
      and(
        eq(schema.timeEntries.userId, scope.userId),
        eq(schema.timeEntries.running, true),
      ),
    )
    .for('update')
  if (!running) {
    return null
  }

  const isToday = input.workDate === todayIn({ timeZone: timezone })
  const nowTime = nowTimeIn({ timeZone: timezone })
  const interruption = isToday
    ? interruptionOf({ session: running, span: input, nowTime })
    : null
  if (!interruption) {
    return null
  }

  const { before, resumeAt } = interruption
  const isStillGoing = resumeAt === null
  if (isStillGoing) {
    // Spotkanie trwa: zadanie wstrzymane od jego początku, wraca przyciskiem „Kontynuuj”.
    await transaction
      .update(schema.timeEntries)
      .set({
        running: false,
        paused: true,
        endTime: before!.endTime,
        durationMinutes: before!.durationMinutes,
      })
      .where(eq(schema.timeEntries.id, running.id))

    return {
      title: running.title,
      from: before!.endTime,
      to: input.endTime!,
      resumed: false,
    }
  }

  const resumedAt = new Date(startedAtFor({ startTime: resumeAt, nowTime }))
  if (before) {
    await transaction
      .update(schema.timeEntries)
      .set({
        running: false,
        paused: false,
        endTime: before.endTime,
        durationMinutes: before.durationMinutes,
      })
      .where(eq(schema.timeEntries.id, running.id))
    await transaction.insert(schema.timeEntries).values({
      userId: running.userId,
      workspaceId: running.workspaceId,
      taskTypeId: running.taskTypeId,
      projectId: running.projectId,
      title: running.title,
      link: running.link,
      storyPoints: running.storyPoints,
      estimateMinutes: running.estimateMinutes,
      workDate: running.workDate,
      startTime: resumeAt,
      endTime: null,
      durationMinutes: 0,
      running: true,
      startedAt: resumedAt,
    })
  } else {
    await transaction
      .update(schema.timeEntries)
      .set({ startTime: resumeAt, startedAt: resumedAt })
      .where(eq(schema.timeEntries.id, running.id))
  }

  return {
    title: running.title,
    from: input.startTime!,
    to: input.endTime!,
    resumed: true,
  }
}

export interface CreateEntryProps {
  scope: Scope
  input: z.infer<typeof entryInput>
}

export async function createEntry(props: CreateEntryProps) {
  const { scope, input } = props

  const result = await database.transaction(async (transaction) => {
    const timezone = await userTimezone({ transaction, scope })
    if (input.running) {
      const { started } = await startTimer({
        transaction,
        scope,
        input,
        timezone,
      })

      return { row: started, interrupted: null }
    }

    await check({ transaction, scope, input, timezone })
    await checkNewEntryDate({ transaction, scope, input, timezone })
    const interrupted = await pauseRunningFor({
      transaction,
      scope,
      input,
      timezone,
    })
    const [created] = await transaction
      .insert(schema.timeEntries)
      .values({ ...clean({ input }), ...owner({ scope }), startedAt: null })
      .returning()

    return { row: created!, interrupted }
  })

  return { ...toEntry(result.row), interrupted: result.interrupted }
}

export interface StartTimerForProps {
  scope: Scope
  input: TimeEntryInput
}

export async function startTimerFor(props: StartTimerForProps) {
  const { scope, input } = props

  const result = await database.transaction(async (transaction) =>
    startTimer({
      transaction,
      scope,
      input,
      timezone: await userTimezone({ transaction, scope }),
    }),
  )

  return timerResult({ timerRows: result })
}

export interface StopEntryProps {
  scope: Scope
  id: string
}

/** Koniec pracy nad zadaniem: zatrzymany wpis nie trafia do wstrzymanych. */
export async function stopEntry(props: StopEntryProps) {
  const { scope, id } = props

  const row = await database.transaction(async (transaction) => {
    const entry = await ownEntry({ transaction, scope, id })
    if (!entry.running) {
      return entry
    }

    return stop({
      transaction,
      entry,
      timezone: await userTimezone({ transaction, scope }),
    })
  })

  return toEntry(row)
}

export interface PauseEntryProps {
  scope: Scope
  id: string
}

/** Przerwa: sesja się kończy, a zadanie czeka na pasku z przyciskiem „Wznów”. */
export async function pauseEntry(props: PauseEntryProps) {
  const { scope, id } = props

  const row = await database.transaction(async (transaction) => {
    const entry = await ownEntry({ transaction, scope, id })
    if (!entry.running) {
      return entry
    }

    return stop({
      transaction,
      entry,
      timezone: await userTimezone({ transaction, scope }),
      paused: true,
    })
  })

  return toEntry(row)
}

export interface ResumeTaskProps {
  scope: Scope
  id: string
}

/**
 * Wznów: nowa sesja (nowy odcinek czasu) z tym samym tytułem, linkiem, typem, projektem i SP.
 * Działający timer innego zadania zostaje wstrzymany, więc można swobodnie skakać między zadaniami.
 */
export async function resumeTask(props: ResumeTaskProps) {
  const { scope, id } = props

  const result = await database.transaction((transaction) =>
    resumeEntry({ transaction, account: scope, id }),
  )

  return timerResult({ timerRows: result })
}

export interface DismissPausedProps {
  scope: Scope
  id: string
}

/** Zadanie skończone: znika z paska wstrzymanych (zalogowany czas zostaje). */
export async function dismissPaused(props: DismissPausedProps) {
  const { scope, id } = props

  await database.transaction(async (transaction) => {
    const entry = await ownEntry({ transaction, scope, id })

    await setFinished({ transaction, scope, ref: entry, finished: true })
  })

  return
}

export interface DeleteTaskProps {
  scope: Scope
  input: z.infer<typeof taskDeleteInput>
}

/**
 * Edycja zadania z raportu: tytuł, link, projekt i SP zmieniają się we wszystkich wpisach
 * zadania naraz (zadanie = wpisy z tym samym linkiem, a bez linku z tym samym typem i tytułem).
 */
export async function deleteTask(props: DeleteTaskProps) {
  const { scope, input } = props

  const eqs = input.date ? [eq(schema.timeEntries.workDate, input.date)] : []

  const deleted = await database
    .delete(schema.timeEntries)
    .where(and(mine({ scope }), sameTaskAs({ ref: input.ref }), ...eqs))
    .returning({ id: schema.timeEntries.id })
  const isNotFound = deleted.length === 0
  if (isNotFound) {
    throw notFound()
  }

  return { deleted: deleted.length }
}

export interface UpdateTaskProps {
  scope: Scope
  input: z.infer<typeof taskUpdateInput>
}

export async function updateTask(props: UpdateTaskProps) {
  const { scope, input } = props

  const rows = await database.transaction(async (transaction) => {
    const timezone = await userTimezone({ transaction, scope })
    const found = await transaction
      .select()
      .from(schema.timeEntries)
      .where(and(mine({ scope }), sameTaskAs({ ref: input.ref })))
    const isNotFound = found.length === 0
    if (isNotFound) {
      throw notFound()
    }

    const estimateMinutes = input.estimateMinutes
    const noEstimateMinutes = estimateMinutes === undefined

    const optionalEstimateMinutes = noEstimateMinutes ? {} : { estimateMinutes }

    const changes = {
      title: input.title,
      link: input.link,
      projectId: input.projectId,
      storyPoints: input.storyPoints,
      ...optionalEstimateMinutes,
    }
    const updated = []

    for (const row of found) {
      const next: TimeEntryInput = { ...toEntry(row), ...changes }

      await check({ transaction, scope, input: next, timezone })
      const cleaned = clean({ input: next })
      const [saved] = await transaction
        .update(schema.timeEntries)
        .set({
          title: cleaned.title,
          link: cleaned.link,
          projectId: cleaned.projectId,
          storyPoints: cleaned.storyPoints,
          estimateMinutes: cleaned.estimateMinutes,
        })
        .where(eq(schema.timeEntries.id, row.id))
        .returning()

      updated.push(saved!)
    }

    return updated
  })

  return rows
    .sort((left, right) =>
      (left.workDate + (left.startTime ?? '')).localeCompare(
        right.workDate + (right.startTime ?? ''),
      ),
    )
    .map(toEntry)
}

export interface UpdateNoteProps {
  scope: Scope
  id: string
  note: string | null
}

/** Sama notatka (np. odhaczony checkbox na liście), bez walidacji całego wpisu. */
export async function updateNote(props: UpdateNoteProps) {
  const { scope, id, note } = props

  const row = await database.transaction(async (transaction) => {
    const entry = await ownEntry({ transaction, scope, id })
    if (!note) {
      const [type] = await transaction
        .select({ req: schema.taskTypes.descriptionRequirement })
        .from(schema.taskTypes)
        .where(eq(schema.taskTypes.id, entry.taskTypeId))
      const requiresStoryPoints = type?.req === FieldRequirement.Required
      if (requiresStoryPoints) {
        throw invalid({ field: EntryField.Note })
      }
    }

    const [updated] = await transaction
      .update(schema.timeEntries)
      .set({ note })
      .where(eq(schema.timeEntries.id, entry.id))
      .returning()

    return updated!
  })

  return toEntry(row)
}

export interface UpdateEntryProps {
  scope: Scope
  id: string
  input: z.infer<typeof entryInput>
}

export async function updateEntry(props: UpdateEntryProps) {
  const { scope, id, input } = props

  const row = await database.transaction(async (transaction) => {
    const entry = await ownEntry({ transaction, scope, id })
    const timezone = await userTimezone({ transaction, scope })

    await check({ transaction, scope, input, timezone })

    if (input.running) {
      await stopRunning({ transaction, scope, timezone, exceptId: id })
    }

    const trimmed = await trimNeighboursOf({
      transaction,
      scope,
      id,
      input,
      timezone,
    })
    const hasPausedAndNoRunning = entry.paused && !entry.running

    const paused = input.running ? false : hasPausedAndNoRunning

    const [updated] = await transaction
      .update(schema.timeEntries)
      .set({
        ...clean({ input }),
        startedAt: timerStart({ input, previous: entry, timezone }),
        // Edycja działającego wpisu nie zmienia wstrzymania; zatrzymanie w formularzu je kończy.
        paused: paused,
      })
      .where(eq(schema.timeEntries.id, id))
      .returning()

    return { updated: updated!, trimmed }
  })

  return { ...toEntry(row.updated), trimmed: row.trimmed }
}

interface TrimNeighboursOfProps {
  transaction: Tx
  scope: Scope
  id: string
  input: TimeEntryInput
  timezone: string
}

/**
 * Nowe godziny edytowanego wpisu przycinają sąsiadów z tego samego dnia, na których zaczyna
 * nachodzić (trimNeighbours). Działający wpis kończy się „teraz”.
 */
async function trimNeighboursOf(
  props: TrimNeighboursOfProps,
): Promise<Array<TrimmedNeighbour>> {
  const { transaction, scope, id, input, timezone } = props

  const { startTime } = input
  const endTime = input.running
    ? nowTimeIn({ timeZone: timezone })
    : input.endTime
  const hasSpan = startTime !== null && endTime !== null
  if (!hasSpan) {
    return []
  }

  const neighbours = await transaction
    .select({
      id: schema.timeEntries.id,
      title: schema.timeEntries.title,
      startTime: schema.timeEntries.startTime,
      endTime: schema.timeEntries.endTime,
      running: schema.timeEntries.running,
    })
    .from(schema.timeEntries)
    .where(
      and(mine({ scope }), eq(schema.timeEntries.workDate, input.workDate)),
    )
    .for('update')
  const trimmed = trimNeighbours({
    edited: { id, startTime, endTime },
    neighbours,
  })

  for (const neighbour of trimmed) {
    await transaction
      .update(schema.timeEntries)
      .set({
        startTime: neighbour.startTime,
        endTime: neighbour.endTime,
        durationMinutes: neighbour.durationMinutes,
      })
      .where(eq(schema.timeEntries.id, neighbour.id))
  }

  return trimmed
}

export interface DeleteEntryProps {
  scope: Scope
  id: string
}

export async function deleteEntry(props: DeleteEntryProps) {
  const { scope, id } = props

  const [row] = await database
    .delete(schema.timeEntries)
    .where(and(eq(schema.timeEntries.id, id), mine({ scope })))
    .returning({ id: schema.timeEntries.id })
  if (!row) {
    throw notFound()
  }

  return
}

export interface ListEntriesOnProps {
  scope: Scope
  date: string
}

/** Wpisy z jednego dnia, od najnowszych. */
export async function listEntriesOn(props: ListEntriesOnProps) {
  const { scope, date } = props

  return (await entriesOn({ transaction: database, scope, date })).map(toEntry)
}

export interface ListEntriesInRangeProps {
  scope: Scope
  requestedFrom: string
  to: string
}

/**
 * Wpisy z zakresu dni (raporty). Plan Free widzi tylko ostatnie dni z FREE_LIMITS
 * (jak w cenniku): pilnowane tutaj, nie tylko w interfejsie.
 */
export async function listEntriesInRange(props: ListEntriesInRangeProps) {
  const { scope, requestedFrom, to } = props

  const [user] = await database
    .select({ plan: schema.users.plan, roles: schema.users.roles })
    .from(schema.users)
    .where(eq(schema.users.id, scope.userId))
  const oldest = addDays({
    value: todayIn({
      timeZone: await userTimezone({ transaction: database, scope }),
    }),
    days: -(FREE_LIMITS.historyDays - 1),
  })
  const exceedsHistory = !hasProAccess({ user }) && requestedFrom < oldest

  const from = exceedsHistory ? oldest : requestedFrom
  const isReversedRange = to < from
  if (isReversedRange) {
    return []
  }

  const rows = await database
    .select()
    .from(schema.timeEntries)
    .where(
      and(
        mine({ scope }),
        gte(schema.timeEntries.workDate, from),
        lte(schema.timeEntries.workDate, to),
      ),
    )
    .orderBy(
      asc(schema.timeEntries.workDate),
      asc(schema.timeEntries.createdAt),
    )

  return rows.map(toEntry)
}
