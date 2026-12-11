import { describe, expect, it } from 'vitest'
import type { TimeEntry } from '../../src/features/time-entries/data/dto'
import { WorkKind } from '../../src/features/task-types/domain/work-types'
import {
  UNFINISHED_LIMIT,
  unfinishedTasks,
} from '../../src/features/time-entries/domain/unfinished'

const today = '2026-11-18'
let count = 0

interface MakeTimeEntryProps {
  over: Partial<TimeEntry>
}

const makeTimeEntry = (props: MakeTimeEntryProps): TimeEntry => {
  const { over } = props

  const id = `e${++count}`
  const createdAt = `2026-11-17T08:00:${String(count).padStart(2, '0')}Z`

  return {
    id,
    finishedAt: null,
    taskTypeId: 'task',
    projectId: null,
    title: 'PAY-142 Gateway',
    link: null,
    storyPoints: 5,
    workDate: '2026-11-17',
    startTime: null,
    endTime: null,
    durationMinutes: 30,
    note: null,
    overtimeMinutes: null,
    overtimeNote: null,
    estimateMinutes: null,
    extensionMinutes: null,
    extensionNote: null,
    running: false,
    paused: false,
    startedAt: null,
    createdAt,
    ...over,
  }
}

const kinds = { task: WorkKind.Task, meet: WorkKind.Meeting }
const kindOf = (id: string) => kinds[id as keyof typeof kinds]

describe('unfinished tasks', () => {
  it('Should list tasks from previous days with their total time, newest first', () => {
    const older = makeTimeEntry({
      over: { title: 'Older', workDate: '2026-11-12' },
    })
    const timeEntry = makeTimeEntry({
      over: {
        workDate: '2026-11-13',
        durationMinutes: 60,
      },
    })
    const secondEntry = makeTimeEntry({
      over: {
        workDate: '2026-11-17',
        startTime: '14:00',
        durationMinutes: 45,
      },
    })
    const thirdEntry = makeTimeEntry({
      over: {
        workDate: '2026-11-17',
        startTime: '09:00',
        durationMinutes: 15,
      },
    })
    const list = unfinishedTasks({
      entries: [older, timeEntry, secondEntry, thirdEntry],
      today,
      kindOf,
    })

    expect(list.map((unfinishedTask) => unfinishedTask.entry.title)).toEqual([
      'PAY-142 Gateway',
      'Older',
    ])
    expect(list[0]).toMatchObject({
      entry: { id: secondEntry.id },
      workedMinutes: 120,
      sessions: 3,
      lastDate: '2026-11-17',
    })
  })

  it('Should skip finished tasks, tasks worked on today, running ones and meetings', () => {
    const list = unfinishedTasks({
      entries: [
        makeTimeEntry({
          over: { title: 'Done', finishedAt: '2026-11-17T16:00:00Z' },
        }),
        makeTimeEntry({ over: { title: 'Also today' } }),
        makeTimeEntry({ over: { title: 'Also today', workDate: today } }),
        makeTimeEntry({ over: { title: 'Running', running: true } }),
        makeTimeEntry({ over: { title: 'Daily', taskTypeId: 'meet' } }),
        makeTimeEntry({ over: { title: 'Unknown type', taskTypeId: 'gone' } }),
        makeTimeEntry({ over: { title: 'Too old', workDate: '2026-11-01' } }),
        makeTimeEntry({ over: { title: 'Keep' } }),
      ],
      today,
      kindOf,
    })

    expect(list.map((unfinishedTask) => unfinishedTask.entry.title)).toEqual([
      'Keep',
    ])
  })

  it('Should group by link first, like the rest of the app', () => {
    const link = 'https://acme.atlassian.net/browse/PAY-9'
    const list = unfinishedTasks({
      entries: [
        makeTimeEntry({
          over: {
            title: 'PAY-9 Old name',
            link,
            workDate: '2026-11-16',
          },
        }),
        makeTimeEntry({ over: { title: 'PAY-9 New name', link } }),
      ],
      today,
      kindOf,
    })

    expect(list).toHaveLength(1)
    expect(list[0]!.entry.title).toBe('PAY-9 New name')
  })

  it('Should keep the list short', () => {
    const many = Array.from({ length: 10 }, (_unused, index) =>
      makeTimeEntry({ over: { title: `T${index}` } }),
    )

    expect(unfinishedTasks({ entries: many, today, kindOf })).toHaveLength(
      UNFINISHED_LIMIT,
    )
  })
})
