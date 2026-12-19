import { z } from '#/lib/zod'
import { dateSchema, idSchema } from '#/shared/data/dto'

/** Kontrakt API (work-sessions): typy DTO i schematy Zod sprawdzające odpowiedzi serwera. */

/** Zwykłe godziny pracy albo nadgodziny (doliczane po stałych godzinach). */
export enum WorkSessionKind {
  Regular = 'regular',
  Overtime = 'overtime',
}

/** Czas pracy: od kiedy do kiedy użytkownik był w pracy (włączany w ustawieniach dnia pracy). */
export interface WorkSession {
  id: string
  kind: WorkSessionKind
  workDate: string
  /** 'HH:MM' w strefie użytkownika. */
  startTime: string
  /** 'HH:MM'; null, dopóki sesja trwa. */
  endTime: string | null
  running: boolean
  /** Dokładny start z przycisku (ISO); null = sesja dopisana ręcznie. */
  startedAt: string | null
}

/** Sesja dopisana albo poprawiona ręcznie: dzień i godziny od–do. */
export interface WorkSessionInput {
  kind: WorkSessionKind
  workDate: string
  startTime: string
  endTime: string
}

export const workSessionSchema = z.object({
  id: idSchema,
  kind: z.enum(WorkSessionKind).default(WorkSessionKind.Regular),
  workDate: dateSchema,
  startTime: z.string(),
  endTime: z.string().nullable(),
  running: z.boolean(),
  startedAt: z.string().nullable(),
})
