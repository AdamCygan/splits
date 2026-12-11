import { describe, expect, it } from 'vitest'
import type { QuickTemplate } from '../../src/features/templates/data/dto'
import type { TaskType } from '../../src/features/task-types/data/dto'
import type { TimeEntry } from '../../src/features/time-entries/data/dto'
import {
  aggregateTasks,
  dayTaskGroups,
} from '../../src/features/tasks/domain/task-groups'
import {
  defaultChoice,
  templateNeeds,
  templateNeedsDialog,
  templatePlan,
} from '../../src/features/templates/domain/templates'
import {
  blockIndexAt,
  timelineAxis,
} from '../../src/features/day/domain/day-summary'
import { maxOf, percentOf } from '../../src/shared/domain/numbers'
import {
  nextSort,
  reportRange,
  CustomPeriod,
  PeriodPreset,
  TaskSort,
} from '../../src/features/reports/domain/report'
import {
  taskDayTimeline,
  taskNotes,
} from '../../src/features/tasks/domain/task-insights'
import {
  currentSprint,
  startedSprints,
  upcomingSprint,
} from '../../src/features/sprints/domain/sprints'
import { foldText } from '../../src/shared/domain/text'
import {
  clampWorkDate,
  dayTotals,
  historyStart,
} from '../../src/features/settings/domain/workday'
import { TimeInputMode } from '../../src/features/settings/data/dto'
import {
  WorkKind,
  FieldRequirement,
} from '../../src/features/task-types/domain/work-types'
import { SortDir } from '../../src/shared/domain/sort'

let count = 0

interface EntryProps {
  patch: Partial<TimeEntry>
}

const entry = (props: EntryProps): TimeEntry => {
  const { patch } = props

  const id = String(++count)
  const createdAt = `2026-11-26T10:00:${String(count).padStart(2, '0')}.000Z`

  return {
    id,
    finishedAt: null,
    taskTypeId: 'task',
    projectId: null,
    title: 'PAY-142 Payment gateway',
    link: null,
    storyPoints: 3,
    workDate: '2026-11-26',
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
    ...patch,
  }
}

interface TypeProps {
  patch?: Partial<TaskType>
}

const type = (props: TypeProps = {}): TaskType => {
  const { patch = {} } = props

  return {
    id: 'task',
    kind: WorkKind.Task,
    name: 'Task',
    color: '#00f',
    isSystem: true,
    titleLabel: 'Title',
    defaultTitle: '',
    linkRequirement: FieldRequirement.Optional,
    linkLabel: '',
    descriptionRequirement: FieldRequirement.Optional,
    storyPointsRequirement: FieldRequirement.Required,
    defaultStoryPoints: 1,
    defaultTimeInput: TimeInputMode.Duration,
    countsAsFocusWork: true,
    sortOrder: 0,
    archivedAt: null,
    ...patch,
  }
}

interface TemplateProps {
  patch?: Partial<QuickTemplate>
}

const template = (props: TemplateProps = {}): QuickTemplate => {
  const { patch = {} } = props

  return {
    id: 'tpl',
    label: 'Stand-up',
    title: 'Daily stand-up',
    taskTypeId: 'meeting',
    projectId: null,
    askProject: false,
    storyPoints: null,
    defaultDurationMinutes: 15,
    hotkey: 1,
    schedule: [],
    sortOrder: 0,
    ...patch,
  }
}

describe('task groups', () => {
  it('Should aggregate sessions into tasks, latest first', () => {
    const tasks = aggregateTasks({
      entries: [
        entry({ patch: { title: 'A', workDate: '2026-11-24' } }),
        entry({
          patch: {
            title: 'B',
            workDate: '2026-11-25',
            finishedAt: '2026-11-25T12:00:00Z',
          },
        }),
        entry({
          patch: { title: 'A', workDate: '2026-11-26', startTime: '09:00' },
        }),
      ],
    })

    expect(
      tasks.map((taskAggregate) => [
        taskAggregate.latest.title,
        taskAggregate.sessions.length,
        taskAggregate.workedMinutes,
        taskAggregate.finished,
      ]),
    ).toEqual([
      ['A', 2, 120, false],
      ['B', 1, 60, true],
    ])
  })

  it('Should order a day: running task on top, sessions chronologically', () => {
    const groups = dayTaskGroups({
      entries: [
        entry({
          patch: {
            title: 'A',
            startTime: '10:00',
            storyPoints: 2,
            estimateMinutes: 90,
          },
        }),
        entry({ patch: { title: 'A', startTime: '08:00', storyPoints: 5 } }),
        entry({ patch: { title: 'B', running: true, startTime: '11:00' } }),
      ],
    })

    expect(groups.map((dayTaskGroup) => dayTaskGroup.latest.title)).toEqual([
      'B',
      'A',
    ])
    const group = groups[1]!

    expect(group.sessions.map((timeEntry) => timeEntry.startTime)).toEqual([
      '08:00',
      '10:00',
    ])
    expect(group).toMatchObject({
      doneMinutes: 120,
      storyPoints: 5,
      estimateMinutes: 90,
    })
  })
})

describe('workday', () => {
  it('Should keep the shown day within today and the plan history', () => {
    const min = historyStart({ today: '2026-11-26', historyDays: 30 })

    expect(min).toBe('2026-10-28')
    expect(
      clampWorkDate({ date: undefined, today: '2026-11-26', minDate: min }),
    ).toBe('2026-11-26')
    expect(
      clampWorkDate({ date: '2026-12-01', today: '2026-11-26', minDate: min }),
    ).toBe('2026-11-26')
    expect(
      clampWorkDate({ date: '2026-01-01', today: '2026-11-26', minDate: min }),
    ).toBe('2026-10-28')
    expect(
      clampWorkDate({ date: '2026-01-01', today: '2026-11-26', minDate: null }),
    ).toBe('2026-01-01')
  })

  it('Should total the day and count a task’s points once', () => {
    const totals = dayTotals({
      entries: [
        entry({ patch: { title: 'A' } }),
        entry({ patch: { title: 'A' } }),
        entry({ patch: { title: 'B', storyPoints: 2 } }),
      ],
      types: [type()],
      targetMinutes: 240,
    })

    expect(totals).toMatchObject({
      minutes: 180,
      storyPoints: 5,
      entries: 3,
      progress: 75,
    })
  })
})

describe('templates', () => {
  const meeting = type({
    patch: {
      id: 'meeting',
      kind: WorkKind.Meeting,
      storyPointsRequirement: FieldRequirement.Hidden,
    },
  })

  it('Should ask only for what is missing', () => {
    const needs = templateNeeds({
      template: template({ patch: { defaultDurationMinutes: null } }),
      type: meeting,
      projects: [],
      isToday: false,
    })

    expect(needs.duration).toBe(true)
    expect(templateNeedsDialog({ needs, scheduled: false })).toBe(true)
    // Spotkanie z harmonogramu ma godziny, więc czasu nie trzeba podawać.
    expect(templateNeedsDialog({ needs, scheduled: true })).toBe(false)
  })

  it('Should plan an entry, a scheduled meeting and a timer', () => {
    const options = { workDate: '2026-11-26', now: '09:31' }

    expect(
      templatePlan({
        template: template(),
        type: meeting,
        choice: defaultChoice({ template: template() }),
        options,
      }),
    ).toMatchObject({
      kind: 'entry',
      input: { durationMinutes: 15, startTime: null, storyPoints: null },
    })
    expect(
      templatePlan({
        template: template(),
        type: meeting,
        choice: defaultChoice({ template: template() }),
        options: {
          ...options,
          at: { template: template(), start: '09:30', end: '09:45' },
        },
      }),
    ).toMatchObject({
      kind: 'entry',
      input: { startTime: '09:30', endTime: '09:45', durationMinutes: 15 },
    })
    const timer = template({ patch: { defaultDurationMinutes: null } })

    expect(
      templatePlan({
        template: timer,
        type: meeting,
        choice: defaultChoice({ template: timer }),
        options,
      }),
    ).toMatchObject({
      kind: 'timer',
      input: { startTime: '09:31' },
    })
  })

  it('Should place a quick meeting right before now while a timer runs', () => {
    const options = { workDate: '2026-11-26', now: '10:45', endsNow: true }

    expect(
      templatePlan({
        template: template(),
        type: meeting,
        choice: defaultChoice({ template: template() }),
        options,
      }),
    ).toMatchObject({
      kind: 'entry',
      input: { startTime: '10:30', endTime: '10:45', durationMinutes: 15 },
    })
    // Tuż po północy nie ma miejsca na 15 minut: zostaje sam czas trwania.
    expect(
      templatePlan({
        template: template(),
        type: meeting,
        choice: defaultChoice({ template: template() }),
        options: {
          ...options,
          now: '00:05',
        },
      }),
    ).toMatchObject({ kind: 'entry', input: { startTime: null } })
  })
})

it('Should fold text for comparisons', () => {
  expect(foldText({ text: 'Źródło ŁÓDŹ' })).toBe('zrodlo lodz')
})

describe('sprint lists', () => {
  const sprints = [
    { id: 'a', startsOn: '2026-10-01', endsOn: '2026-10-14' },
    { id: 'b', startsOn: '2026-11-19', endsOn: '2026-12-02' },
    { id: 'c', startsOn: '2026-12-03', endsOn: '2026-12-16' },
    { id: 'd', startsOn: '2026-12-17', endsOn: '2026-12-30' },
  ]
  const today = '2026-11-27'

  it('Should list started sprints newest first, optionally within the plan history', () => {
    expect(
      startedSprints({ sprints, today }).map(
        (startedSprint) => startedSprint.id,
      ),
    ).toEqual(['b', 'a'])
    expect(
      startedSprints({ sprints, today, oldest: '2026-10-29' }).map(
        (startedSprint) => startedSprint.id,
      ),
    ).toEqual(['b'])
  })

  it('Should find the current and the next sprint', () => {
    expect(currentSprint({ sprints, today })?.id).toBe('b')
    expect(upcomingSprint({ sprints, today })?.id).toBe('c')
    expect(currentSprint({ sprints, today: '2026-11-01' })).toBeUndefined()
  })
})

describe('report period', () => {
  const base = {
    sprint: undefined,
    custom: { from: '2026-11-01', to: '2026-11-10' },
    today: '2026-11-27',
    weekStartsOn: 1,
    oldest: null,
  }

  it('Should use a sprint, a preset or custom dates', () => {
    expect(
      reportRange({
        options: {
          ...base,
          period: 'sprint:x',
          sprint: { startsOn: '2026-11-19', endsOn: '2026-12-02' },
        },
      }).range,
    ).toEqual({ from: '2026-11-19', to: '2026-12-02' })
    expect(
      reportRange({ options: { ...base, period: PeriodPreset.ThisWeek } })
        .range,
    ).toEqual({
      from: '2026-11-23',
      to: '2026-11-29',
    })
    expect(
      reportRange({ options: { ...base, period: CustomPeriod.Custom } }).range,
    ).toEqual(base.custom)
  })

  it('Should clamp to the plan history and say so', () => {
    const result = reportRange({
      options: {
        ...base,
        period: CustomPeriod.Custom,
        oldest: '2026-11-05',
      },
    })

    expect(result).toEqual({
      range: { from: '2026-11-05', to: '2026-11-10' },
      clamped: true,
    })
  })

  it('Should toggle the sort direction or start from the natural one', () => {
    expect(
      nextSort({
        sort: { by: TaskSort.Minutes, dir: SortDir.Desc },
        by: TaskSort.Minutes,
      }),
    ).toEqual({
      by: TaskSort.Minutes,
      dir: SortDir.Asc,
    })
    expect(
      nextSort({
        sort: { by: TaskSort.Minutes, dir: SortDir.Desc },
        by: TaskSort.Title,
      }),
    ).toEqual({
      by: TaskSort.Title,
      dir: SortDir.Asc,
    })
    expect(
      nextSort({
        sort: { by: TaskSort.Title, dir: SortDir.Asc },
        by: TaskSort.Last,
      }),
    ).toEqual({
      by: TaskSort.Last,
      dir: SortDir.Desc,
    })
  })
})

describe('numbers', () => {
  it('Should compute a share and the largest known value', () => {
    expect(percentOf({ part: 30, total: 120 })).toBe(25)
    expect(percentOf({ part: 5, total: 0 })).toBe(0)
    expect(percentOf({ part: 200, total: 100, limit: true })).toBe(100)
    expect(maxOf({ values: [null, 3, undefined, 8] })).toBe(8)
    expect(maxOf({ values: [null] })).toBeNull()
  })
})

describe('day and task timelines', () => {
  interface SessionProps {
    id: string
    start: string | null
    end: string | null
    minutes: number
    extra?: Partial<TimeEntry>
  }

  const session = (props: SessionProps) => {
    const { id, start, end, minutes, extra = {} } = props

    return {
      id,
      workDate: '2026-11-20',
      startTime: start,
      endTime: end,
      durationMinutes: minutes,
      note: null,
      overtimeNote: null,
      extensionNote: null,
      ...extra,
    } as TimeEntry
  }

  it('Should build an hour-aligned day axis with ticks', () => {
    const axis = timelineAxis({
      span: { start: 9 * 60 + 20, end: 17 * 60 + 10 },
    })

    expect(axis.from).toBe(540)
    expect(axis.to).toBe(1080)
    expect(axis.ticks).toEqual([540, 660, 780, 900, 1020])
    expect(axis.x(810)).toBe(50)
    expect(axis.at(0.5)).toBe(810)
    const blocks = [
      { start: 540, end: 600 },
      { start: 660, end: 720 },
    ]

    expect(blockIndexAt({ blocks, minute: 690 })).toBe(1)
    expect(blockIndexAt({ blocks, minute: 630 })).toBe(-1)
  })

  it('Should place task sessions and other work on the day line', () => {
    const own = [
      session({ id: 'a', start: '09:00', end: '10:00', minutes: 60 }),
      session({ id: 'b', start: null, end: null, minutes: 15 }),
    ]
    const all = [
      ...own,
      session({ id: 'c', start: '10:00', end: '10:30', minutes: 30 }),
    ]
    const line = taskDayTimeline({
      date: '2026-11-20',
      sessions: own,
      sameDays: all,
    })

    expect(
      line.segments.map((taskDaySegment) => [
        taskDaySegment.entry.id,
        taskDaySegment.own,
      ]),
    ).toEqual([
      ['a', true],
      ['c', false],
    ])
    expect(line.untimedMinutes).toBe(15)
    expect(line.place({ start: 540, end: 585 })).toEqual({ left: 0, width: 50 })
  })

  it('Should list notes, overtime and extension reasons in order', () => {
    const notes = taskNotes({
      sessions: [
        session({
          id: 'a',
          start: '09:00',
          end: '10:00',
          minutes: 60,
          extra: {
            note: 'Done',
            overtimeNote: 'Release',
          },
        }),
        session({
          id: 'b',
          start: null,
          end: null,
          minutes: 15,
          extra: { extensionNote: 'Tests' },
        }),
      ],
    })

    expect(notes.map((note) => [note.entryId, note.kind])).toEqual([
      ['a', 'note'],
      ['a', 'overtime'],
      ['b', 'extension'],
    ])
  })
})
