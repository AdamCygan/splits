import { describe, expect, it } from 'vitest'
import type { TaskRow } from '../../src/features/reports/domain/report'
import {
  NO_TASK_FILTERS,
  activeFilterCount,
  filterTaskRows,
  groupTaskList,
  matchesStatus,
  matchesTaskQuery,
  taskPeriodRange,
  taskStatus,
  TaskStatusFilter,
  TaskStatus,
  TaskGrouping,
  TaskPeriodId,
} from '../../src/features/tasks/domain/task-list'
import { EstimateStatus } from '../../src/features/sprints/domain/sprint-stats'
import type { TaskRowHolder } from '../../src/features/tasks/domain/task-list'

interface RowProps {
  over: Partial<TaskRow>
}

const row = (props: RowProps): TaskRowHolder => {
  const { over } = props

  return {
    row: {
      key: over.title ?? 'x',
      title: 'x',
      link: null,
      taskKey: null,
      taskTypeId: 'task',
      projectId: null,
      storyPoints: null,
      minutes: 60,
      overtimeMinutes: 0,
      overtimeNotes: [],
      estimateMinutes: null,
      extensionMinutes: 0,
      extensionNotes: [],
      sessions: 1,
      days: 1,
      first: '2026-11-20',
      last: '2026-11-20',
      running: false,
      ...over,
    },
  }
}

describe('task list', () => {
  const items = [
    row({
      over: {
        title: 'A',
        taskTypeId: 'review',
        minutes: 30,
        last: '2026-11-25',
      },
    }),
    row({
      over: {
        title: 'B',
        taskTypeId: 'task',
        minutes: 300,
        last: '2026-11-20',
      },
    }),
    row({
      over: {
        title: 'C',
        taskTypeId: 'review',
        minutes: 45,
        last: '2026-11-20',
      },
    }),
  ]

  it('Should group by kind of work, most time first, keeping the order inside', () => {
    expect(
      groupTaskList({ items, by: TaskGrouping.Kind }).map((taskGroup) => [
        taskGroup.key,
        taskGroup.minutes,
        taskGroup.items.map((item) => item.row.title),
      ]),
    ).toEqual([
      ['task', 300, ['B']],
      ['review', 75, ['A', 'C']],
    ])
  })

  it('Should group by the day of last work, newest first, or not at all', () => {
    expect(
      groupTaskList({ items, by: TaskGrouping.Day }).map(
        (taskGroup) => taskGroup.key,
      ),
    ).toEqual(['2026-11-25', '2026-11-20'])
    expect(groupTaskList({ items, by: TaskGrouping.None })).toEqual([
      { key: 'all', items, minutes: 375 },
    ])
  })

  it('Should know done, running and in-progress tasks for the status filter', () => {
    const finished = new Set(['A'])

    expect(taskStatus({ row: items[0]!.row, finished })).toBe(TaskStatus.Done)
    expect(taskStatus({ row: { key: 'A', running: true }, finished })).toBe(
      TaskStatus.Running,
    )
    expect(taskStatus({ row: items[1]!.row, finished })).toBe(TaskStatus.Open)
    expect(
      matchesStatus({
        status: TaskStatus.Running,
        filter: TaskStatusFilter.Open,
      }),
    ).toBe(true)
    expect(
      matchesStatus({ status: TaskStatus.Done, filter: TaskStatusFilter.Open }),
    ).toBe(false)
    expect(
      matchesStatus({ status: TaskStatus.Done, filter: TaskStatusFilter.Done }),
    ).toBe(true)
    expect(
      matchesStatus({ status: TaskStatus.Open, filter: TaskStatusFilter.All }),
    ).toBe(true)
  })
})

describe('task list filters and period', () => {
  const base: TaskRow = {
    key: 'a',
    title: 'Fix login retry',
    link: 'https://jira.example.com/browse/PH-12',
    taskKey: 'PH-12',
    taskTypeId: 't1',
    projectId: null,
    storyPoints: 3,
    minutes: 120,
    overtimeMinutes: 0,
    overtimeNotes: [],
    estimateMinutes: null,
    extensionMinutes: 0,
    extensionNotes: [],
    sessions: 2,
    days: 1,
    first: '2026-11-20',
    last: '2026-11-21',
    running: false,
  }
  const rows = [
    { row: base, estimate: { status: EstimateStatus.Over } },
    {
      row: {
        ...base,
        key: 'b',
        title: 'Review PR',
        link: null,
        taskKey: null,
        taskTypeId: 't2',
      },
      estimate: null,
    },
  ]

  it('Should filter by text in title, link or ticket number', () => {
    const filters = { ...NO_TASK_FILTERS, query: 'ph-12' }

    expect(
      filterTaskRows({ rows, filters, finished: new Set() }).map(
        (filterTaskRow) => filterTaskRow.row.key,
      ),
    ).toEqual(['a'])
    expect(matchesTaskQuery({ row: rows[1]!.row, query: 'review' })).toBe(true)
  })

  it('Should filter by type, estimate and status', () => {
    expect(
      filterTaskRows({
        rows,
        filters: { ...NO_TASK_FILTERS, typeId: 't2' },
        finished: new Set(),
      }),
    ).toHaveLength(1)
    expect(
      filterTaskRows({
        rows,
        filters: { ...NO_TASK_FILTERS, estimate: EstimateStatus.Over },
        finished: new Set(),
      })[0]?.row.key,
    ).toBe('a')
    expect(
      filterTaskRows({
        rows,
        filters: { ...NO_TASK_FILTERS, status: TaskStatusFilter.Done },
        finished: new Set(['b']),
      })[0]?.row.key,
    ).toBe('b')
  })

  it('Should count filters that differ from the defaults', () => {
    expect(
      activeFilterCount({
        filters: NO_TASK_FILTERS,
        choice: TaskPeriodId.Last30Days,
      }),
    ).toBe(0)
    expect(
      activeFilterCount({
        filters: {
          ...NO_TASK_FILTERS,
          typeId: 'x',
          status: TaskStatusFilter.Open,
        },
        choice: TaskPeriodId.Last90Days,
      }),
    ).toBe(3)
  })

  it('Should build the date range for a period or a sprint', () => {
    const today = '2026-11-27'

    expect(
      taskPeriodRange({
        options: {
          choice: TaskPeriodId.Last30Days,
          sprint: undefined,
          today,
          oldest: null,
          freeDays: null,
        },
      }),
    ).toEqual({ from: '2026-10-29', to: today })
    expect(
      taskPeriodRange({
        options: {
          choice: TaskPeriodId.Last90Days,
          sprint: undefined,
          today,
          oldest: '2026-10-29',
          freeDays: 30,
        },
      }).from,
    ).toBe('2026-10-29')
    const sprint = { startsOn: '2026-10-01', endsOn: '2026-12-10' }

    expect(
      taskPeriodRange({
        options: {
          choice: 'sprint:s',
          sprint,
          today,
          oldest: '2026-10-29',
          freeDays: 30,
        },
      }),
    ).toEqual({ from: '2026-10-29', to: today })
    expect(
      taskPeriodRange({
        options: {
          choice: 'sprint:s',
          sprint,
          today,
          oldest: null,
          freeDays: null,
        },
      }).from,
    ).toBe('2026-10-01')
  })
})
