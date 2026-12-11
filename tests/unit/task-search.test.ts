import { describe, expect, it } from 'vitest'
import type { TimeEntry } from '../../src/features/time-entries/data/dto'
import {
  groupSearchResults,
  likePattern,
} from '../../src/features/tasks/domain/task-search'

let count = 0

interface MakeTimeEntryProps {
  over: Partial<TimeEntry>
}

const makeTimeEntry = (props: MakeTimeEntryProps): TimeEntry => {
  const { over } = props

  const id = `e${++count}`
  const createdAt = `2026-11-10T08:00:${String(count).padStart(2, '0')}Z`

  return {
    id,
    finishedAt: null,
    taskTypeId: 'task',
    projectId: null,
    title: 'PAY-139 Refund API',
    link: null,
    storyPoints: 3,
    workDate: '2026-11-10',
    startTime: null,
    endTime: null,
    durationMinutes: 60,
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

describe('task search', () => {
  it('Should group sessions into tasks, newest first, with totals and state', () => {
    const results = groupSearchResults({
      entries: [
        makeTimeEntry({
          over: {
            workDate: '2026-11-10',
            finishedAt: '2026-11-11T10:00:00Z',
          },
        }),
        makeTimeEntry({
          over: { workDate: '2026-11-11', durationMinutes: 30 },
        }),
        makeTimeEntry({
          over: {
            title: 'PAY-140 Refund UI',
            workDate: '2026-11-20',
            running: true,
          },
        }),
      ],
    })

    expect(
      results.map((result) => [
        result.entry.title,
        result.workedMinutes,
        result.sessions,
        result.lastDate,
        result.finished,
        result.running,
      ]),
    ).toEqual([
      ['PAY-140 Refund UI', 60, 1, '2026-11-20', false, true],
      ['PAY-139 Refund API', 90, 2, '2026-11-11', true, false],
    ])
  })

  it('Should treat % and _ in the query as plain characters', () => {
    expect(likePattern({ query: ' 50%_off ' })).toBe('%50\\%\\_off%')
  })
})
