import { createdEntrySchema, timeEntrySchema, updatedEntrySchema } from '../dto'
import type {
  CreatedEntry,
  TaskRef,
  TaskSearchResult,
  TaskUpdateInput,
  TimeEntry,
  UpdatedEntry,
  TimeEntryInput,
  TimerStartInput,
  TimerStartResult,
  UnfinishedTask,
} from '../dto'
import { emptyResponse, HttpMethod } from '#/lib/api-client'
import { z } from '#/lib/zod'
import { get, send } from '#/shared/data/http'
import type { R } from '#/shared/data/http'
import type {
  UpdatedCount,
  RankedSearchResult,
  DeletedCount,
} from '#/features/time-entries/data/dto'

export interface EntriesApi {
  /** Wpisy z jednego dnia (YYYY-MM-DD), od najnowszych. */
  list: (workDate: string) => R<Array<TimeEntry>>
  /** Wpisy z zakresu dni włącznie (YYYY-MM-DD), do raportów. */
  range: (from: string, to: string) => R<Array<TimeEntry>>
  /** Nowy wpis; wpis w środku działającego timera daje temu zadaniu pauzę na swój czas. */
  create: (input: TimeEntryInput) => R<CreatedEntry>
  /** Zmiana wpisu; nowe godziny przycinają sąsiednie wpisy, na które zaczął nachodzić. */
  update: (id: string, input: TimeEntryInput) => R<UpdatedEntry>
  remove: (id: string) => R<undefined>
  /** Wszystkie wpisy tego samego zadania (ten sam link, a bez linku ten sam tytuł i typ). */
  forTask: (ref: TaskRef) => R<Array<TimeEntry>>
  /** Zmienia tytuł, link, projekt i SP we wszystkich wpisach zadania; zwraca je od najstarszego. */
  updateTask: (ref: TaskRef, input: TaskUpdateInput) => R<Array<TimeEntry>>
  /** Zadanie zakończone albo z powrotem w toku (wszystkie sesje); zwraca liczbę sesji. */
  finishTask: (ref: TaskRef, finished: boolean) => R<UpdatedCount>
  /** Zadania (także zakończone) pasujące do tytułu albo linku, najnowsze najpierw. */
  search: (query: string) => R<Array<TaskSearchResult>>
  /** Paleta poleceń: cała historia, tytuł, link i notatki; fragment notatki przy trafieniu w nią. */
  searchAll: (query: string) => R<Array<RankedSearchResult>>
  /** Niezakończone zadania z poprzednich dni, najświeższe najpierw. */
  unfinished: () => R<Array<UnfinishedTask>>
  /** Zmienia samą notatkę wpisu (np. odhaczony checkbox). */
  updateNote: (id: string, note: string | null) => R<TimeEntry>
  /** Usuwa wszystkie sesje zadania (albo tylko z `date`); zwraca ich liczbę. */
  removeTask: (ref: TaskRef, date: string | null) => R<DeletedCount>
  /** Działający timer albo null. */
  running: () => R<TimeEntry | null>
  /** Startuje timer; poprzedni działający zatrzymuje się automatycznie. */
  start: (input: TimerStartInput) => R<TimerStartResult>
  /** Zatrzymuje timer teraz (czas serwera w strefie użytkownika); zadanie uznajemy za skończone. */
  stop: (id: string) => R<TimeEntry>
  /** Przerwa: sesja się kończy, zadanie trafia do wstrzymanych. */
  pause: (id: string) => R<TimeEntry>
  /** Nowa sesja tego samego zadania; działający timer innego zadania zostaje wstrzymany. */
  resume: (id: string) => R<TimerStartResult>
  /** Zadanie skończone: znika z listy wstrzymanych. */
  dismiss: (id: string) => R<undefined>
  /** Wstrzymane dziś zadania (najświeższe najpierw). */
  paused: () => R<Array<TimeEntry>>
}

/** Wywołania API (/api/v1) tej funkcji; kształt odpowiedzi sprawdzają schematy z dto.ts. */
export const entriesApi: EntriesApi = {
  list: (workDate) =>
    get({
      path: `/time-entries?date=${encodeURIComponent(workDate)}`,
      schema: z.array(timeEntrySchema),
    }),
  range: (from, to) =>
    get({
      path: `/time-entries?${new URLSearchParams({ from, to }).toString()}`,
      schema: z.array(timeEntrySchema),
    }),
  create: (input) =>
    send({
      method: HttpMethod.POST,
      path: '/time-entries',
      schema: createdEntrySchema,
      body: input,
    }),
  update: (id, input) =>
    send({
      method: HttpMethod.PUT,
      path: `/time-entries/${id}`,
      schema: updatedEntrySchema,
      body: input,
    }),
  remove: (id) =>
    send({
      method: HttpMethod.DELETE,
      path: `/time-entries/${id}`,
      schema: emptyResponse,
    }),
  forTask: (ref) => {
    const optionalLink: Record<string, string> = ref.link
      ? { link: ref.link }
      : {}

    return get({
      path: `/time-entries/by-task?${new URLSearchParams({
        taskTypeId: ref.taskTypeId,
        title: ref.title,
        ...optionalLink,
      }).toString()}`,
      schema: z.array(timeEntrySchema),
    })
  },
  updateTask: (ref, input) =>
    send({
      method: HttpMethod.PUT,
      path: '/time-entries/task',
      schema: z.array(timeEntrySchema),
      body: {
        ref: {
          taskTypeId: ref.taskTypeId,
          title: ref.title,
          link: ref.link,
        },
        ...input,
      },
    }),
  updateNote: (id, note) =>
    send({
      method: HttpMethod.PATCH,
      path: `/time-entries/${id}/note`,
      schema: timeEntrySchema,
      body: { note },
    }),
  finishTask: (ref, finished) =>
    send({
      method: HttpMethod.POST,
      path: '/time-entries/task/finish',
      schema: z.object({ updated: z.number() }),
      body: {
        ref: { taskTypeId: ref.taskTypeId, title: ref.title, link: ref.link },
        finished,
      },
    }),
  search: (query) =>
    get({
      path: `/time-entries/search?${new URLSearchParams({ q: query }).toString()}`,
      schema: z.array(
        z.object({
          entry: timeEntrySchema,
          workedMinutes: z.number(),
          sessions: z.number(),
          lastDate: z.string(),
          finished: z.boolean(),
          running: z.boolean(),
        }),
      ),
    }),
  searchAll: (query) =>
    get({
      path: `/time-entries/search/all?${new URLSearchParams({ q: query }).toString()}`,
      schema: z.array(
        z.object({
          entry: timeEntrySchema,
          workedMinutes: z.number(),
          sessions: z.number(),
          lastDate: z.string(),
          finished: z.boolean(),
          running: z.boolean(),
          snippet: z.string().nullable(),
        }),
      ),
    }),
  unfinished: () =>
    get({
      path: '/time-entries/unfinished',
      schema: z.array(
        z.object({
          entry: timeEntrySchema,
          workedMinutes: z.number(),
          sessions: z.number(),
          lastDate: z.string(),
        }),
      ),
    }),
  removeTask: (ref, date) =>
    send({
      method: HttpMethod.POST,
      path: '/time-entries/task/delete',
      schema: z.object({ deleted: z.number() }),
      body: {
        ref: { taskTypeId: ref.taskTypeId, title: ref.title, link: ref.link },
        date,
      },
    }),
  running: () =>
    get({ path: '/time-entries/running', schema: timeEntrySchema.nullable() }),
  start: (input) =>
    send({
      method: HttpMethod.POST,
      path: '/time-entries/timer',
      schema: z.object({
        started: timeEntrySchema,
        stopped: timeEntrySchema.nullable(),
      }),
      body: input,
    }),
  stop: (id) =>
    send({
      method: HttpMethod.POST,
      path: `/time-entries/${id}/stop`,
      schema: timeEntrySchema,
    }),
  pause: (id) =>
    send({
      method: HttpMethod.POST,
      path: `/time-entries/${id}/pause`,
      schema: timeEntrySchema,
    }),
  resume: (id) =>
    send({
      method: HttpMethod.POST,
      path: `/time-entries/${id}/resume`,
      schema: z.object({
        started: timeEntrySchema,
        stopped: timeEntrySchema.nullable(),
      }),
    }),
  dismiss: (id) =>
    send({
      method: HttpMethod.POST,
      path: `/time-entries/${id}/dismiss`,
      schema: emptyResponse,
    }),
  paused: () =>
    get({ path: '/time-entries/paused', schema: z.array(timeEntrySchema) }),
}
