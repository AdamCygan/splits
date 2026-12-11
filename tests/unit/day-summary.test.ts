import { describe, expect, it } from 'vitest'
import type { TimeEntry } from '../../src/features/time-entries/data/dto'
import type { WorkBreak } from '../../src/features/breaks/data/dto'
import {
  blockIndexAt,
  daySummary,
} from '../../src/features/day/domain/day-summary'
import {
  WorkKind,
  FieldRequirement,
} from '../../src/features/task-types/domain/work-types'

let count = 0

interface MakeTimeEntryProps {
  over: Partial<TimeEntry>
}

const makeTimeEntry = (props: MakeTimeEntryProps): TimeEntry => {
  const { over } = props

  const id = `e${++count}`

  return {
    id,
    finishedAt: null,
    taskTypeId: 'task',
    projectId: null,
    title: 'PAY-1 Checkout',
    link: null,
    storyPoints: 3,
    workDate: '2026-11-20',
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
    createdAt: '2026-11-20T08:00:00Z',
    ...over,
  }
}

interface BreakEntryProps {
  startTime: string
  endTime: string
  minutes: number
}

const breakEntry = (props: BreakEntryProps): WorkBreak => {
  const { startTime, endTime, minutes } = props

  const id = `b${++count}`

  return {
    id,
    workDate: '2026-11-20',
    startTime,
    endTime,
    durationMinutes: minutes,
    running: false,
    startedAt: null,
    resumeEntryId: null,
  }
}

const types = [
  {
    id: 'task',
    kind: WorkKind.Task,
    storyPointsRequirement: FieldRequirement.Required,
  },
  {
    id: 'meet',
    kind: WorkKind.Meeting,
    storyPointsRequirement: FieldRequirement.Hidden,
  },
] as const

describe('day summary', () => {
  const entries = [
    makeTimeEntry({
      over: {
        startTime: '09:00',
        endTime: '10:30',
        durationMinutes: 90,
      },
    }),
    makeTimeEntry({
      over: {
        taskTypeId: 'meet',
        title: 'Daily',
        startTime: '10:30',
        endTime: '10:45',
        durationMinutes: 15,
        storyPoints: null,
      },
    }),
    makeTimeEntry({
      over: {
        startTime: '10:45',
        endTime: '12:00',
        durationMinutes: 75,
      },
    }),
    makeTimeEntry({
      over: {
        title: 'PAY-2 Refunds',
        startTime: '12:00',
        endTime: '12:30',
        durationMinutes: 30,
      },
    }),
    makeTimeEntry({
      over: {
        title: 'PAY-2 Refunds',
        durationMinutes: 20,
        overtimeMinutes: 20,
      },
    }),
  ]
  const summary = daySummary({
    entries,
    breaks: [breakEntry({ startTime: '12:30', endTime: '13:00', minutes: 30 })],
    types: [...types],
  })

  it('Should sum the day and split focus work from meetings', () => {
    expect(summary).toMatchObject({
      minutes: 230,
      focusMinutes: 215,
      meetingMinutes: 15,
      meetings: 1,
      overtimeMinutes: 20,
      breakMinutes: 30,
      untimedMinutes: 20,
      span: { start: 9 * 60, end: 13 * 60 },
    })
  })

  it('Should find the longest stretch without meetings and count task switches', () => {
    // 10:45–12:30: dwie sesje różnych zadań bez przerwy między nimi.
    expect(summary.longestFocus).toBe(105)
    // PAY-1 → Daily → PAY-1 → PAY-2
    expect(summary.switches).toBe(3)
  })

  it('Should list tasks longest first and the timeline in order, with breaks', () => {
    expect(
      summary.tasks.map((taskRow) => [
        taskRow.title,
        taskRow.minutes,
        taskRow.sessions,
      ]),
    ).toEqual([
      ['PAY-1 Checkout', 165, 2],
      ['PAY-2 Refunds', 50, 2],
      ['Daily', 15, 1],
    ])
    expect(summary.blocks.map((dayBlock) => dayBlock.kind)).toEqual([
      'work',
      'work',
      'work',
      'work',
      'break',
    ])
    expect(summary.byType).toEqual([
      { taskTypeId: 'task', minutes: 215 },
      { taskTypeId: 'meet', minutes: 15 },
    ])
  })

  it('Should have no timeline for a day without set hours', () => {
    const empty = daySummary({
      entries: [makeTimeEntry({ over: {} })],
      breaks: [],
      types: [...types],
    })

    expect(empty.span).toBeNull()
    expect(empty.untimedMinutes).toBe(60)
  })

  it('Should list entries without set hours, like a meeting logged by duration', () => {
    const day = daySummary({
      entries: [
        makeTimeEntry({ over: { startTime: '09:00', endTime: '10:00' } }),
        makeTimeEntry({
          over: {
            taskTypeId: 'meet',
            title: 'Refinement',
            durationMinutes: 30,
            storyPoints: null,
          },
        }),
      ],
      breaks: [],
      types: [...types],
    })

    expect(
      day.untimed.map((entry) => [
        entry.taskTypeId,
        entry.title,
        entry.minutes,
      ]),
    ).toEqual([['meet', 'Refinement', 30]])
  })

  it('Should pick the meeting on top when it sits inside a longer session', () => {
    const blocks = [
      { start: 7 * 60, end: 9 * 60 },
      { start: 8 * 60 + 30, end: 8 * 60 + 40 },
    ]

    expect(blockIndexAt({ blocks, minute: 8 * 60 + 35 })).toBe(1)
    expect(blockIndexAt({ blocks, minute: 8 * 60 })).toBe(0)
    expect(blockIndexAt({ blocks, minute: 10 * 60 })).toBe(-1)
  })
})
