import { describe, expect, it } from 'vitest'
import type {
  TimeEntry,
  TimeEntryInput,
} from '../../src/features/time-entries/data/dto'
import {
  validateEntry,
  withExtension,
} from '../../src/features/time-entries/domain/entries'
import {
  groupTasks,
  reportCsv,
  totalsOf,
  TaskSort,
} from '../../src/features/reports/domain/report'
import {
  estimateOf,
  EstimateStatus,
} from '../../src/features/sprints/domain/sprint-stats'
import { FieldRequirement } from '../../src/features/task-types/domain/work-types'

const meeting: TimeEntryInput = {
  taskTypeId: 'm',
  projectId: null,
  title: 'Sprint planning',
  link: null,
  storyPoints: null,
  workDate: '2026-11-12',
  startTime: '10:00',
  endTime: '11:00',
  durationMinutes: 60,
  note: null,
  overtimeMinutes: null,
  overtimeNote: null,
  estimateMinutes: null,
  extensionMinutes: null,
  extensionNote: null,
  running: false,
}
const type = {
  linkRequirement: FieldRequirement.Optional,
  descriptionRequirement: FieldRequirement.Optional,
  storyPointsRequirement: FieldRequirement.Optional,
} as const

interface FieldsProps {
  input: TimeEntryInput
}

const fields = (props: FieldsProps) => {
  const { input } = props

  return validateEntry({ input, type }).map(
    (entryIssue) => `${entryIssue.field}:${entryIssue.code}`,
  )
}

interface EntryProps {
  over: Partial<TimeEntry>
}

const entry = (props: EntryProps): TimeEntry => {
  const { over } = props

  const id = crypto.randomUUID()

  return {
    ...meeting,
    id,
    finishedAt: null,
    paused: false,
    startedAt: null,
    createdAt: '2026-11-12T10:00:00Z',
    ...over,
  }
}

describe('extension (a meeting that ran over)', () => {
  it('Should be part of the entry time and always come with a reason', () => {
    const ok = { ...meeting, durationMinutes: 80, endTime: '11:20' }

    expect(
      fields({
        input: { ...ok, extensionMinutes: 20, extensionNote: 'Scope talk' },
      }),
    ).toEqual([])
    expect(fields({ input: { ...ok, extensionMinutes: 20 } })).toEqual([
      'extensionNote:required',
    ])
    expect(
      fields({ input: { ...ok, extensionNote: 'Orphan reason' } }),
    ).toEqual(['extension:required'])
    expect(
      fields({ input: { ...ok, extensionMinutes: 90, extensionNote: 'x' } }),
    ).toEqual(['extension:over_duration'])
    expect(
      fields({
        input: {
          ...ok,
          extensionMinutes: 20,
          extensionNote: 'x'.repeat(1001),
        },
      }),
    ).toEqual(['extensionNote:too_long'])
  })

  it('Should move the end time by the extra time and keep the plan', () => {
    const planned = entry({ over: {} })
    const extended = withExtension({
      entry: planned,
      extension: 20,
      reason: 'Scope talk',
    })

    expect(extended).toMatchObject({
      startTime: '10:00',
      endTime: '11:20',
      durationMinutes: 80,
      extensionMinutes: 20,
      extensionNote: 'Scope talk',
    })
    // Zmiana przedłużenia liczy od planu (60 min), a usunięcie wraca do planu.
    const again = withExtension({
      entry: entry({ over: { ...extended, endTime: '11:20' } }),
      extension: 45,
      reason: 'Longer',
    })

    expect(again).toMatchObject({ endTime: '11:45', durationMinutes: 105 })
    expect(
      withExtension({
        entry: entry({ over: { ...extended, endTime: '11:20' } }),
        extension: null,
        reason: null,
      }),
    ).toMatchObject({
      endTime: '11:00',
      durationMinutes: 60,
      extensionMinutes: null,
      extensionNote: null,
    })
  })

  it('Should fall back to a duration when the end would pass midnight', () => {
    const late = entry({
      over: {
        startTime: '23:30',
        endTime: '23:50',
        durationMinutes: 20,
      },
    })

    expect(
      withExtension({ entry: late, extension: 30, reason: 'Late incident' }),
    ).toMatchObject({
      startTime: null,
      endTime: null,
      durationMinutes: 50,
    })
  })
})

describe('task estimate', () => {
  it('Should reject estimates outside 1 minute to 1000 hours', () => {
    expect(fields({ input: { ...meeting, estimateMinutes: 240 } })).toEqual([])
    expect(fields({ input: { ...meeting, estimateMinutes: 0 } })).toEqual([
      'estimate:invalid',
    ])
    expect(fields({ input: { ...meeting, estimateMinutes: 60_001 } })).toEqual([
      'estimate:invalid',
    ])
  })

  it('Should belong to the task and be compared with the real time of all sessions', () => {
    const task = { taskTypeId: 'm', title: 'PAY-1', link: null }
    const rows = groupTasks({
      entries: [
        entry({
          over: { ...task, durationMinutes: 120, estimateMinutes: 240 },
        }),
        entry({
          over: {
            ...task,
            workDate: '2026-11-13',
            durationMinutes: 170,
            estimateMinutes: null,
          },
        }),
        entry({
          over: {
            title: 'Planning',
            durationMinutes: 80,
            extensionMinutes: 20,
            extensionNote: 'Scope talk',
          },
        }),
      ],
      types: [{ id: 'm', storyPointsRequirement: FieldRequirement.Optional }],
    })
    const pay = rows.find((taskRow) => taskRow.title === 'PAY-1')!

    expect(pay).toMatchObject({ minutes: 290, estimateMinutes: 240 })
    expect(estimateOf({ row: pay, scale: [] })).toMatchObject({
      status: EstimateStatus.Over,
      overBy: 50,
      source: 'estimate',
    })
    expect(
      estimateOf({ row: { ...pay, [TaskSort.Minutes]: 200 }, scale: [] })!
        .status,
    ).toBe(EstimateStatus.Within)
    expect(
      estimateOf({ row: { ...pay, [TaskSort.Minutes]: 100 }, scale: [] })!
        .status,
    ).toBe(EstimateStatus.Under)

    expect(totalsOf({ rows })).toMatchObject({
      extensionMinutes: 20,
      estimated: { tasks: 1, estimateMinutes: 240, actualMinutes: 290 },
    })
    const csv = reportCsv({
      rows,
      labels: {
        head: ['Task'],
        typeName: () => '',
        projectName: () => '',
      },
    }).split('\r\n')

    expect(csv.find((line) => line.startsWith('PAY-1'))).toMatch(/,240,50,0,$/)
    expect(csv.find((line) => line.startsWith('Planning'))).toMatch(
      /,,,20,Scope talk$/,
    )
  })
})
