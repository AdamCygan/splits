import { describe, expect, it } from 'vitest'
import type { Sprint } from '../../src/features/sprints/data/dto'
import type { TimeEntry } from '../../src/features/time-entries/data/dto'
import {
  averageMinutesPerSp,
  estimateOf,
  sprintDay,
  sprintStats,
  timeGoalProgress,
  EstimateStatus,
  GoalPace,
} from '../../src/features/sprints/domain/sprint-stats'
import { FieldRequirement } from '../../src/features/task-types/domain/work-types'
import { TaskSort } from '../../src/features/reports/domain/report'

const types = [
  { id: 'task', storyPointsRequirement: FieldRequirement.Required },
  { id: 'meeting', storyPointsRequirement: FieldRequirement.Hidden },
]
const sprint: Sprint = {
  id: 's1',
  number: 14,
  name: 'Sprint 14',
  goal: null,
  startsOn: '2026-11-02',
  endsOn: '2026-11-15',
  capacityStoryPoints: 30,
  fromCadence: true,
  timeGoals: [],
}
let count = 0

interface EntryProps {
  over: Partial<TimeEntry>
}

const entry = (props: EntryProps): TimeEntry => {
  const { over } = props

  const id = `e${count++}`
  const createdAt = `2026-11-03T10:00:0${count % 10}Z`

  return {
    id,
    finishedAt: null,
    taskTypeId: 'task',
    projectId: null,
    title: 'PAY-142',
    link: null,
    storyPoints: 5,
    workDate: '2026-11-03',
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

describe('sprintStats', () => {
  it('Should count only entries inside the sprint and SP once per task', () => {
    const stats = sprintStats({
      sprint,
      entries: [
        entry({ over: { durationMinutes: 120 } }),
        entry({ over: { durationMinutes: 180, workDate: '2026-11-04' } }),
        entry({
          over: { title: 'PAY-150', storyPoints: 3, durationMinutes: 240 },
        }),
        entry({
          over: {
            taskTypeId: 'meeting',
            title: 'Planning',
            storyPoints: null,
            durationMinutes: 90,
          },
        }),
        entry({
          over: { title: 'Old', workDate: '2026-11-01', durationMinutes: 600 },
        }),
        entry({
          over: { title: 'Next', workDate: '2026-11-16', durationMinutes: 600 },
        }),
      ],
      types,
    })

    expect(stats.minutes).toBe(630)
    expect(stats.storyPoints).toBe(8)
    expect(stats.tasks).toBe(3)
    // (120 + 180 + 240) min na 8 SP: spotkanie bez SP nie zawyża wyniku.
    expect(stats.minutesPerSp).toBe(68)
    expect(
      stats.types.map((typeRow) => [typeRow.taskTypeId, typeRow.minutes]),
    ).toEqual([
      ['task', 540],
      ['meeting', 90],
    ])
  })

  it('Should be empty for a sprint without entries', () => {
    expect(sprintStats({ sprint, entries: [], types })).toMatchObject({
      minutes: 0,
      storyPoints: 0,
      minutesPerSp: null,
      types: [],
    })
  })
})

describe('averageMinutesPerSp', () => {
  it('Should weight sprints by their story points', () => {
    expect(
      averageMinutesPerSp({
        stats: [
          { minutesPerSp: 120, storyPoints: 30 },
          { minutesPerSp: 240, storyPoints: 10 },
          { minutesPerSp: null, storyPoints: 0 },
        ],
      }),
    ).toBe(150)
    expect(
      averageMinutesPerSp({ stats: [{ minutesPerSp: null, storyPoints: 0 }] }),
    ).toBeNull()
  })
})

describe('sprintDay', () => {
  it('Should clamp to the sprint', () => {
    expect(sprintDay({ sprint, today: '2026-11-02' })).toEqual({
      day: 1,
      total: 14,
    })
    expect(sprintDay({ sprint, today: '2026-11-10' })).toEqual({
      day: 9,
      total: 14,
    })
    expect(sprintDay({ sprint, today: '2026-12-01' })).toEqual({
      day: 14,
      total: 14,
    })
    expect(sprintDay({ sprint, today: '2026-10-01' })).toEqual({
      day: 1,
      total: 14,
    })
  })
})

describe('estimateOf', () => {
  const scale = [
    { points: 1, maxMinutes: 120 },
    { points: 3, maxMinutes: 480 },
    { points: 5, maxMinutes: 960 },
  ]

  it('Should compare time with the range for the task’s story points', () => {
    expect(
      estimateOf({
        row: { [TaskSort.StoryPoints]: 3, [TaskSort.Minutes]: 300 },
        scale,
      }),
    ).toMatchObject({
      status: EstimateStatus.Within,
      min: 120,
      max: 480,
      overBy: 0,
    })
    expect(
      estimateOf({
        row: { [TaskSort.StoryPoints]: 3, [TaskSort.Minutes]: 480 },
        scale,
      })?.status,
    ).toBe(EstimateStatus.Within)
    expect(
      estimateOf({
        row: { [TaskSort.StoryPoints]: 3, [TaskSort.Minutes]: 600 },
        scale,
      }),
    ).toMatchObject({
      status: EstimateStatus.Over,
      overBy: 120,
    })
    expect(
      estimateOf({
        row: { [TaskSort.StoryPoints]: 3, [TaskSort.Minutes]: 120 },
        scale,
      })?.status,
    ).toBe(EstimateStatus.Under)
    expect(
      estimateOf({
        row: { [TaskSort.StoryPoints]: 1, [TaskSort.Minutes]: 30 },
        scale,
      })?.status,
    ).toBe(EstimateStatus.Within)
  })
  it('Should have no verdict without story points or outside the scale', () => {
    expect(
      estimateOf({
        row: { [TaskSort.StoryPoints]: null, [TaskSort.Minutes]: 300 },
        scale,
      }),
    ).toBeNull()
    expect(
      estimateOf({
        row: { [TaskSort.StoryPoints]: 8, [TaskSort.Minutes]: 300 },
        scale,
      }),
    ).toBeNull()
  })
})

describe('sprint time goals', () => {
  it('Should compare time per kind of work with the goal and the pace', () => {
    const progress = timeGoalProgress({
      goals: [
        { taskTypeId: 'review', minutes: 360 },
        { taskTypeId: 'meeting', minutes: 300 },
        { taskTypeId: 'pair', minutes: 120 },
      ],
      types: [
        { taskTypeId: 'review', minutes: 150 },
        { taskTypeId: 'meeting', minutes: 60 },
        { taskTypeId: 'pair', minutes: 150 },
      ],
      day: 5,
      total: 10,
    })

    expect(progress).toEqual([
      // Połowa sprintu, cel 6h: oczekiwane 3h, jest 2h 30m (mniej niż 90%) → w tyle.
      {
        taskTypeId: 'review',
        goal: 360,
        minutes: 150,
        left: 210,
        expected: 180,
        status: GoalPace.Behind,
      },
      {
        taskTypeId: 'meeting',
        goal: 300,
        minutes: 60,
        left: 240,
        expected: 150,
        status: GoalPace.Behind,
      },
      {
        taskTypeId: 'pair',
        goal: 120,
        minutes: 150,
        left: 0,
        expected: 60,
        status: 'done',
      },
    ])
    expect(
      timeGoalProgress({
        goals: [{ taskTypeId: 'review', minutes: 360 }],
        types: [],
        day: 1,
        total: 10,
      })[0],
    ).toMatchObject({ minutes: 0, expected: 36, status: GoalPace.Behind })
    expect(
      timeGoalProgress({
        goals: [{ taskTypeId: 'review', minutes: 360 }],
        types: [{ taskTypeId: 'review', minutes: 170 }],
        day: 5,
        total: 10,
      })[0]!.status,
    ).toBe(GoalPace.OnTrack)
  })
})
