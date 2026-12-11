import { describe, expect, it } from 'vitest'
import type { TimeEntry } from '../../src/features/time-entries/data/dto'
import {
  byType,
  groupTasks,
  isValidRange,
  presetRange,
  reportCsv,
  sortRows,
  spForType,
  totalsOf,
  PeriodPreset,
  TaskSort,
} from '../../src/features/reports/domain/report'
import { Locale } from '../../src/i18n/config'
import { SortDir } from '../../src/shared/domain/sort'
import { FieldRequirement } from '../../src/features/task-types/domain/work-types'
import { SummaryPlaceholder } from '../../src/features/tasks/domain/summary'

let count = 0

interface EntryProps {
  patch: Partial<TimeEntry>
}

const entry = (props: EntryProps): TimeEntry => {
  const { patch } = props

  const id = String(++count)
  const createdAt = `2026-11-02T10:00:0${count}.000Z`

  return {
    id,
    finishedAt: null,
    taskTypeId: 'task',
    projectId: null,
    title: 'PAY-142 Payment gateway',
    link: 'https://acme.atlassian.net/browse/PAY-142',
    storyPoints: 3,
    workDate: '2026-11-02',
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

const types = [
  { id: 'task', storyPointsRequirement: FieldRequirement.Required },
  { id: 'cr', storyPointsRequirement: FieldRequirement.Optional },
  { id: 'meeting', storyPointsRequirement: FieldRequirement.Hidden },
] as const

describe('report', () => {
  const entries = [
    entry({ patch: { durationMinutes: 130 } }),
    entry({
      patch: { durationMinutes: 95, workDate: '2026-11-03', storyPoints: 5 },
    }),
    entry({
      patch: {
        taskTypeId: 'cr',
        title: 'CR !481',
        link: 'https://gitlab.com/a/-/merge_requests/481',
        storyPoints: null,
        durationMinutes: 25,
      },
    }),
    entry({
      patch: {
        taskTypeId: 'cr',
        title: 'CR !479',
        link: 'https://gitlab.com/a/-/merge_requests/479',
        storyPoints: 0.5,
        durationMinutes: 20,
      },
    }),
    // Spotkanie z SP zapisanymi zanim typ dostał „bez SP”: w raporcie się nie liczą.
    entry({
      patch: {
        taskTypeId: 'meeting',
        title: 'Planning',
        link: null,
        storyPoints: 0.5,
        durationMinutes: 60,
      },
    }),
  ]

  it('Should group sessions of a task and count its SP once', () => {
    const rows = groupTasks({ entries, types })

    expect(rows).toHaveLength(4)
    const pay = rows.find((taskRow) => taskRow.taskKey === 'PAY-142')!

    expect(pay).toMatchObject({
      minutes: 225,
      sessions: 2,
      days: 2,
      storyPoints: 5,
      first: '2026-11-02',
      last: '2026-11-03',
    })
    expect(
      rows.find((taskRow) => taskRow.title === 'Planning')!.storyPoints,
    ).toBeNull()
    expect(
      rows.find((taskRow) => taskRow.title === 'CR !481')!.storyPoints,
    ).toBeNull()
  })

  it('Should total time and SP, with time per SP from tasks that have SP', () => {
    const totals = totalsOf({ rows: groupTasks({ entries, types }) })

    expect(totals).toEqual({
      minutes: 330,
      overtimeMinutes: 0,
      storyPoints: 5.5,
      tasks: 4,
      // (225 + 20) / 5.5
      minutesPerSp: 45,
      extensionMinutes: 0,
      estimated: { tasks: 0, estimateMinutes: 0, actualMinutes: 0 },
    })
    expect(totalsOf({ rows: [] }).minutesPerSp).toBeNull()
  })

  it('Should split by kind of work in the order of work types', () => {
    const rows = byType({
      rows: groupTasks({ entries, types }),
      typeOrder: ['task', 'cr', 'meeting'],
    })

    expect(
      rows.map((typeRow) => [
        typeRow.taskTypeId,
        typeRow.minutes,
        typeRow.storyPoints,
        typeRow.withoutSp,
      ]),
    ).toEqual([
      ['task', 225, 5, 0],
      ['cr', 45, 0.5, 1],
      ['meeting', 60, 0, 1],
    ])
  })

  it('Should sort tasks without SP below the ones with SP', () => {
    const rows = sortRows({
      rows: groupTasks({ entries, types }),
      by: TaskSort.StoryPoints,
      direction: SortDir.Desc,
    })

    expect(rows.map((taskRow) => taskRow.storyPoints)).toEqual([
      5,
      0.5,
      null,
      null,
    ])
  })

  it('Should pick SP for a work type', () => {
    const review = {
      storyPointsRequirement: FieldRequirement.Optional,
      defaultStoryPoints: null,
    } as const

    expect(spForType({ type: review, value: null })).toBeNull()
    expect(spForType({ type: review, value: 2 })).toBe(2)
    expect(
      spForType({
        type: {
          storyPointsRequirement: FieldRequirement.Hidden,
          defaultStoryPoints: null,
        },
        value: 3,
      }),
    ).toBeNull()
    expect(
      spForType({
        type: {
          storyPointsRequirement: FieldRequirement.Required,
          defaultStoryPoints: 2,
        },
        value: null,
      }),
    ).toBe(2)
  })

  it('Should build calendar ranges', () => {
    // 2026-11-04 to środa; tydzień od poniedziałku.
    expect(
      presetRange({
        preset: PeriodPreset.ThisWeek,
        today: '2026-11-04',
        weekStartsOn: 1,
      }),
    ).toEqual({
      from: '2026-11-02',
      to: '2026-11-08',
    })
    expect(
      presetRange({
        preset: PeriodPreset.LastWeek,
        today: '2026-11-04',
        weekStartsOn: 1,
      }),
    ).toEqual({
      from: '2026-10-26',
      to: '2026-11-01',
    })
    expect(
      presetRange({
        preset: PeriodPreset.ThisMonth,
        today: '2026-11-04',
        weekStartsOn: 1,
      }),
    ).toEqual({
      from: '2026-11-01',
      to: '2026-11-30',
    })
    expect(
      presetRange({
        preset: PeriodPreset.LastMonth,
        today: '2026-01-15',
        weekStartsOn: 1,
      }),
    ).toEqual({
      from: '2025-12-01',
      to: '2025-12-31',
    })
    expect(
      presetRange({
        preset: PeriodPreset.Last30,
        today: '2026-11-04',
        weekStartsOn: 1,
      }),
    ).toEqual({
      from: '2026-10-06',
      to: '2026-11-04',
    })
    expect(
      isValidRange({ range: { from: '2026-11-05', to: '2026-11-04' } }),
    ).toBe(false)
    expect(
      isValidRange({ range: { from: '2026-02-30', to: '2026-03-04' } }),
    ).toBe(false)
  })

  it('Should export CSV safe for spreadsheets', () => {
    const csv = reportCsv({
      rows: groupTasks({
        entries: [
          entry({ patch: { title: '=HYPERLINK("x"), "quoted"', link: null } }),
        ],
        types,
      }),
      labels: { head: ['Task'], typeName: () => 'Task', projectName: () => '' },
    })
    const line = csv.split('\r\n')[1]!

    expect(line.startsWith(`"'=HYPERLINK(""x""), ""quoted"""`)).toBe(true)
    expect(line).toContain(',3,60,1.00,1,1,2026-11-02,2026-11-02')
  })
})

describe('task summary intervals', () => {
  it('Should list time ranges per day for {intervals}', async () => {
    const { sampleValues } =
      await import('../../src/features/time-entries/domain/summary')
    const english = sampleValues({ locale: Locale.En })[
      SummaryPlaceholder.Intervals
    ]

    expect(english).toContain('9:15 AM–11:25 AM (2h 10m)')
    expect(english).toContain('6:40 AM–7:20 AM (40m)')
    expect(english.split('\n')).toHaveLength(3)
    expect(
      sampleValues({ locale: Locale.Pl })[SummaryPlaceholder.Intervals],
    ).toContain('6:40–7:20 (40 min)')
  })
})
