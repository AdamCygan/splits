import { describe, expect, it } from 'vitest'
import type { DayOff } from '../../src/features/days-off/data/dto'
import {
  groupDaysOff,
  sprintAvailability,
} from '../../src/features/days-off/domain/days-off'
import { DayOffKind } from '../../src/features/days-off/data/dto'

interface OffProps {
  date: string
  kind?: DayOff['kind']
  note?: string | null
}

const off = (props: OffProps): DayOff => {
  const { date, kind = DayOffKind.Vacation, note = null } = props

  return {
    date,
    kind,
    note,
  }
}

const WEEK = [1, 2, 3, 4, 5]

describe('days off', () => {
  it('Should join a vacation across the weekend and split by kind', () => {
    // pt 2026-11-13, pn 2026-11-16, wt 17; śr 18 to L4.
    const ranges = groupDaysOff({
      days: [
        off({ date: '2026-11-16' }),
        off({ date: '2026-11-13' }),
        off({ date: '2026-11-17' }),
        off({ date: '2026-11-18', kind: DayOffKind.Sick }),
      ],
      workingDays: WEEK,
    })

    expect(ranges).toEqual([
      {
        from: '2026-11-13',
        to: '2026-11-17',
        kind: DayOffKind.Vacation,
        note: null,
        date: '2026-11-13',
        days: 3,
      },
      {
        from: '2026-11-18',
        to: '2026-11-18',
        kind: DayOffKind.Sick,
        note: null,
        date: '2026-11-18',
        days: 1,
      },
    ])
  })

  it('Should not join days with a working day between them', () => {
    const ranges = groupDaysOff({
      days: [off({ date: '2026-11-16' }), off({ date: '2026-11-18' })],
      workingDays: WEEK,
    })

    expect(
      ranges.map((dayOffRange) => [dayOffRange.from, dayOffRange.to]),
    ).toEqual([
      ['2026-11-16', '2026-11-16'],
      ['2026-11-18', '2026-11-18'],
    ])
  })

  it('Should count the working days a sprint really had', () => {
    const sprint = { startsOn: '2026-11-09', endsOn: '2026-11-20' }

    expect(
      sprintAvailability({
        sprint,
        workingDays: WEEK,
        daysOff: [
          off({ date: '2026-11-11', kind: DayOffKind.Holiday }),
          off({ date: '2026-11-16' }),
          off({ date: '2026-11-17' }),
          off({ date: '2026-11-14' }), // sobota: nie zmniejsza dni roboczych
          off({ date: '2026-11-23' }), // po sprincie
        ],
      }),
    ).toEqual({
      working: 10,
      off: 3,
      available: 7,
      byKind: { holiday: 1, vacation: 2 },
    })
  })
})
