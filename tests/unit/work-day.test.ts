import { describe, expect, it } from 'vitest'
import {
  GAP_MINIMUM_MINUTES,
  merge,
  subtract,
  workDay,
} from '../../src/features/work-time/domain/work-day'
import type {
  CoverSource,
  WorkSpanSource,
} from '../../src/features/work-time/domain/work-day'

interface SessionProps {
  start: string
  end?: string
}

const session = (props: SessionProps): WorkSpanSource => {
  const { start, end } = props

  const endTime = end ?? null
  const running = endTime === null

  return { startTime: start, endTime, running }
}

interface CoverProps {
  start?: string
  end?: string
  minutes?: number
  running?: boolean
}

const cover = (props: CoverProps): CoverSource => {
  const { start, end, minutes = 0, running = false } = props

  const startTime = start ?? null
  const endTime = end ?? null

  return { startTime, endTime, durationMinutes: minutes, running }
}

describe('merge', () => {
  it('Should join overlapping and touching spans and drop empty ones', () => {
    expect(
      merge({
        spans: [
          { start: 60, end: 120 },
          { start: 0, end: 30 },
          { start: 100, end: 150 },
          { start: 150, end: 160 },
          { start: 200, end: 200 },
        ],
      }),
    ).toEqual([
      { start: 0, end: 30 },
      { start: 60, end: 160 },
    ])
  })
})

describe('subtract', () => {
  it('Should keep only the parts not covered', () => {
    expect(
      subtract({
        from: [{ start: 0, end: 100 }],
        remove: [
          { start: 10, end: 20 },
          { start: 15, end: 30 },
          { start: 90, end: 120 },
        ],
      }),
    ).toEqual([
      { start: 0, end: 10 },
      { start: 30, end: 90 },
    ])
  })
})

describe('workDay', () => {
  it('Should find the time between tasks that landed on no entry', () => {
    const day = workDay({
      sessions: [session({ start: '08:00', end: '12:00' })],
      covers: [
        cover({ start: '08:00', end: '09:30' }),
        cover({ start: '09:45', end: '11:00' }),
        // Przerwa też jest „przypisana”: wiadomo, co się działo.
        cover({ start: '11:00', end: '11:15' }),
        // Przeskok między zadaniami: krótszy niż próg, liczy się do sumy, ale nie jest luką.
        cover({ start: '11:18', end: '12:00' }),
      ],
      now: null,
    })

    expect(day.workMinutes).toBe(240)
    expect(day.unloggedMinutes).toBe(18)
    expect(day.gaps).toEqual([{ start: 9 * 60 + 30, end: 9 * 60 + 45 }])
    expect(GAP_MINIMUM_MINUTES).toBeGreaterThan(3)
  })

  it('Should let entries without times shrink the total but not hide a gap', () => {
    const day = workDay({
      sessions: [session({ start: '09:00', end: '10:00' })],
      covers: [cover({ start: '09:00', end: '09:20' }), cover({ minutes: 15 })],
      now: null,
    })

    expect(day.untimedMinutes).toBe(15)
    expect(day.unloggedMinutes).toBe(25)
    expect(day.gaps).toEqual([{ start: 9 * 60 + 20, end: 10 * 60 }])
  })

  it('Should end a running session and a running timer now on today', () => {
    const day = workDay({
      sessions: [session({ start: '08:00' })],
      covers: [cover({ start: '08:30', running: true })],
      now: 9 * 60,
    })

    expect(day.workMinutes).toBe(60)
    expect(day.gaps).toEqual([{ start: 8 * 60, end: 8 * 60 + 30 }])
  })

  it('Should count overlapping sessions once and report entries outside work', () => {
    const day = workDay({
      sessions: [
        session({ start: '08:00', end: '10:00' }),
        session({ start: '09:00', end: '11:00' }),
      ],
      covers: [
        cover({ start: '07:30', end: '08:30' }),
        cover({ start: '08:30', end: '11:00' }),
      ],
      now: null,
    })

    expect(day.workMinutes).toBe(180)
    expect(day.outsideMinutes).toBe(30)
    expect(day.unloggedMinutes).toBe(0)
    expect(day.gaps).toEqual([])
  })
})
