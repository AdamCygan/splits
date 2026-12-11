import { useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { addDays, todayIn } from '#/shared/domain/dates'
import {
  daySummary,
  sessionsOfTask,
  DayBlockKind,
} from '#/features/day/domain/day-summary'
import type { DayBlock } from '#/features/day/domain/day-summary'
import { daysOffQuery } from '#/features/days-off/data/client/queries'
import { projectsQuery } from '#/features/projects/data/client/queries'
import { settingsQuery } from '#/features/settings/data/client/queries'
import { taskTypesQuery } from '#/features/task-types/data/client/queries'
import { breaksQuery } from '#/features/breaks/data/client/queries'
import { rangeEntriesQuery } from '#/features/time-entries/data/client/queries'
import { useUpdateNote } from '#/features/time-entries/controllers/use-update-note'

export interface DayViewModelProps {
  date: string
}

/**
 * ViewModel podsumowania dnia: wpisy i przerwy (bez działających), dzień wolny,
 * sumy z domain/day-summary, nawigacja dzień w przód/tył i otwieranie zadań.
 */
export function useDayViewModel(props: DayViewModelProps) {
  const { date } = props

  const navigate = useNavigate()
  const settings = useQuery(settingsQuery).data
  const types = useQuery(taskTypesQuery).data ?? []
  const projects = useQuery(projectsQuery).data ?? []
  const entries = useQuery(rangeEntriesQuery({ from: date, to: date }))
  const breaks = useQuery(breaksQuery({ date })).data ?? []
  const dayOff = useQuery(daysOffQuery({ from: date, to: date })).data?.[0]
  const updateNote = useUpdateNote()
  const today = todayIn({ timeZone: settings?.timezone })
  const list = (entries.data ?? []).filter((entry) => !entry.running)
  const summary = daySummary({
    entries: list,
    breaks: breaks.filter((workBreak) => !workBreak.running),
    types,
  })
  const typeOf = (id: string | null) => types.find((type) => type.id === id)

  const previous = addDays({ value: date, days: -1 })
  const isPastDay = date < today

  const next = isPastDay ? addDays({ value: date, days: 1 }) : null
  const target = settings?.workdayTargetMinutes ?? 0
  const empty = list.length === 0
  const colorOf = (id: string | null) => typeOf(id)?.color ?? 'var(--wt-custom)'
  const projectOf = (id: string | null) =>
    projects.find((project) => project.id === id)
  const sessionsOf = (key: string) => sessionsOfTask({ entries: list, key })
  const saveNote = (id: string, note: string) =>
    updateNote.mutateAsync({ id, note })

  const openBlock = (block: Pick<DayBlock, 'kind' | 'taskKey'> | undefined) => {
    const row = summary.tasks.find((taskRow) => taskRow.key === block?.taskKey)
    const isNotWorkBlock = !block || block.kind !== DayBlockKind.Work || !row
    if (isNotWorkBlock) {
      return
    }

    const optionalLink = row.link ? { link: row.link } : {}

    void navigate({
      to: '/app/task',
      search: {
        type: row.taskTypeId,
        title: row.title,
        ...optionalLink,
      },
    })
  }

  return {
    date,
    previous,
    /** Następny dzień tylko do dziś (przyszłość jest pusta). */
    next,
    dayOff,
    summary,
    target,
    pending: entries.isPending,
    empty,
    types,
    typeOf,
    /** Kolor rodzaju pracy (z zapasowym, gdy rodzaj zniknął). */
    colorOf,
    projectOf,
    sessionsOf,
    saveNote,
    /** Odcinek pracy na osi (albo wpis bez godzin pod nią) otwiera stronę zadania. */
    openBlock,
  }
}

export type DayViewModel = ReturnType<typeof useDayViewModel>
