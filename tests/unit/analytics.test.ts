import { describe, expect, it } from 'vitest'
import {
  estimateMisses,
  hourHeatmap,
  hourTicks,
  stackOrder,
  timeBuckets,
} from '../../src/features/reports/domain/analytics'
import { WorkKind } from '../../src/features/task-types/domain/work-types'
import { ChartUnit } from '../../src/features/reports/domain/charts'

interface MakeEntryProps {
  workDate: string
  taskTypeId: string
  durationMinutes: number
}

const makeEntry = (props: MakeEntryProps) => {
  const { workDate, taskTypeId, durationMinutes } = props

  return {
    workDate,
    taskTypeId,
    durationMinutes,
  }
}

describe('analytics', () => {
  it('Should bucket time per day with every day of the period', () => {
    const { unit, buckets } = timeBuckets({
      entries: [
        makeEntry({
          workDate: '2026-11-16',
          taskTypeId: 'a',
          durationMinutes: 60,
        }),
        makeEntry({
          workDate: '2026-11-16',
          taskTypeId: 'b',
          durationMinutes: 30,
        }),
        makeEntry({
          workDate: '2026-11-18',
          taskTypeId: 'a',
          durationMinutes: 45,
        }),
      ],
      from: '2026-11-16',
      to: '2026-11-18',
    })

    expect(unit).toBe(ChartUnit.Day)
    expect(
      buckets.map((timeBucket) => [
        timeBucket.from,
        timeBucket.minutes,
        timeBucket.byType,
      ]),
    ).toEqual([
      ['2026-11-16', 90, { a: 60, b: 30 }],
      ['2026-11-17', 0, {}],
      ['2026-11-18', 45, { a: 45 }],
    ])
  })

  it('Should switch to weeks starting on Monday for long periods', () => {
    const { unit, buckets } = timeBuckets({
      entries: [
        makeEntry({
          workDate: '2026-09-02',
          taskTypeId: 'a',
          durationMinutes: 60,
        }),
        makeEntry({
          workDate: '2026-09-06',
          taskTypeId: 'a',
          durationMinutes: 30,
        }),
        makeEntry({
          workDate: '2026-11-16',
          taskTypeId: 'a',
          durationMinutes: 10,
        }),
      ],
      from: '2026-09-01',
      to: '2026-11-17',
    })

    expect(unit).toBe(ChartUnit.Week)
    expect(buckets[0]).toMatchObject({ from: '2026-08-31', minutes: 90 })
    expect(buckets.at(-1)).toMatchObject({
      from: '2026-11-16',
      to: '2026-11-17',
      minutes: 10,
    })
  })

  it('Should spread timed entries over the hours of the weekday grid', () => {
    const map = hourHeatmap({
      entries: [
        { workDate: '2026-11-16', startTime: '09:30', endTime: '11:00' }, // poniedziałek
        { workDate: '2026-11-21', startTime: '22:15', endTime: '22:45' }, // sobota
        { workDate: '2026-11-17', startTime: null, endTime: null },
      ],
    })

    expect(map.cells[0]!.slice(9, 11)).toEqual([30, 60])
    expect(map.cells[5]![22]).toBe(30)
    expect(map).toMatchObject({ max: 60, firstHour: 9, lastHour: 22 })
  })

  it('Should list the biggest estimate misses first', () => {
    const rows = [
      { key: 'a', title: 'A', minutes: 300, estimateMinutes: 240 },
      { key: 'b', title: 'B', minutes: 60, estimateMinutes: 180 },
      { key: 'c', title: 'C', minutes: 90, estimateMinutes: null },
    ]

    expect(
      estimateMisses({ rows }).map((estimateMiss) => [
        estimateMiss.key,
        estimateMiss.diff,
      ]),
    ).toEqual([
      ['b', -120],
      ['a', 60],
    ])
  })

  it('Should order stack layers so neighbours are easy to tell apart', () => {
    const order = stackOrder({
      types: [
        { kind: WorkKind.Meeting, sortOrder: 0 },
        { kind: WorkKind.Task, sortOrder: 1 },
        { kind: WorkKind.CodeReview, sortOrder: 2 },
        { kind: WorkKind.Custom, sortOrder: 3 },
      ],
    })

    expect(order.map((row) => row.kind)).toEqual([
      'task',
      'custom',
      'code_review',
      'meeting',
    ])
  })

  it('Should make round hour ticks', () => {
    expect(
      hourTicks({ maxMinutes: 7 * 60 }).map((hourTick) => hourTick / 60),
    ).toEqual([0, 2, 4, 6, 8])
    expect(
      hourTicks({ maxMinutes: 30 }).map((hourTick) => hourTick / 60),
    ).toEqual([0, 1])
  })
})

describe('story points earned by time worked', () => {
  it('Should use the estimate first, then the SP scale', async () => {
    const { earnedPoints, taskBudget } =
      await import('../../src/features/story-points/domain/sp-scale')
    const scale = [
      { points: 3, maxMinutes: 240 },
      { points: 5, maxMinutes: 480 },
    ]

    expect(taskBudget({ storyPoints: 5, estimateMinutes: null, scale })).toBe(
      480,
    )
    expect(taskBudget({ storyPoints: 5, estimateMinutes: 300, scale })).toBe(
      300,
    )
    expect(
      taskBudget({ storyPoints: 8, estimateMinutes: null, scale }),
    ).toBeNull()
    expect(
      taskBudget({ storyPoints: null, estimateMinutes: null, scale }),
    ).toBeNull()
    // 3 h z 8 h przy 5 SP = 1,9 SP; ponad budżet to najwyżej pełne SP.
    expect(
      earnedPoints({ storyPoints: 5, workedMinutes: 180, budgetMinutes: 480 }),
    ).toBe(1.9)
    expect(
      earnedPoints({ storyPoints: 5, workedMinutes: 600, budgetMinutes: 480 }),
    ).toBe(5)
    expect(
      earnedPoints({ storyPoints: 5, workedMinutes: 0, budgetMinutes: 480 }),
    ).toBe(0)
  })
})
