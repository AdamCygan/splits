import { describe, expect, it } from 'vitest'
import { interruptionOf } from '../../src/features/time-entries/domain/entries'

const task = { workDate: '2026-12-03', startTime: '07:00', running: true }

interface MeetingProps {
  startTime: string | null
  endTime: string | null
}

const meeting = (props: MeetingProps) => {
  const { startTime, endTime } = props

  return {
    workDate: '2026-12-03',
    startTime,
    endTime,
  }
}

describe('entry logged during a running timer', () => {
  it('Should pause the task for the meeting and continue from its end', () => {
    expect(
      interruptionOf({
        session: task,
        span: meeting({ startTime: '08:30', endTime: '08:40' }),
        nowTime: '09:00',
      }),
    ).toEqual({
      before: { startTime: '07:00', endTime: '08:30', durationMinutes: 90 },
      resumeAt: '08:40',
    })
  })

  it('Should only move the start when the meeting began with the timer', () => {
    expect(
      interruptionOf({
        session: task,
        span: meeting({ startTime: '07:00', endTime: '07:15' }),
        nowTime: '09:00',
      }),
    ).toEqual({
      before: null,
      resumeAt: '07:15',
    })
  })

  it('Should pause the task when the daily starts now and keep it paused', () => {
    expect(
      interruptionOf({
        session: task,
        span: meeting({ startTime: '09:00', endTime: '09:15' }),
        nowTime: '09:00',
      }),
    ).toEqual({
      before: { startTime: '07:00', endTime: '09:00', durationMinutes: 120 },
      resumeAt: null,
    })
    // W trakcie spotkania: pauza od jego początku.
    expect(
      interruptionOf({
        session: task,
        span: meeting({ startTime: '08:55', endTime: '09:10' }),
        nowTime: '09:00',
      }),
    ).toEqual({
      before: { startTime: '07:00', endTime: '08:55', durationMinutes: 115 },
      resumeAt: null,
    })
  })

  it('Should pause from now when the meeting is clicked a few minutes early', () => {
    expect(
      interruptionOf({
        session: task,
        span: meeting({ startTime: '09:05', endTime: '09:20' }),
        nowTime: '09:00',
      }),
    ).toEqual({
      before: { startTime: '07:00', endTime: '09:00', durationMinutes: 120 },
      resumeAt: null,
    })
  })

  it.each([
    [
      'starts before the timer',
      meeting({ startTime: '06:50', endTime: '07:10' }),
    ],
    [
      'is planned for later today',
      meeting({ startTime: '15:00', endTime: '15:30' }),
    ],
    ['has no set hours', meeting({ startTime: null, endTime: null })],
    [
      'is on another day',
      {
        ...meeting({ startTime: '08:30', endTime: '08:40' }),
        workDate: '2026-12-02',
      },
    ],
  ])('Should leave the timer alone when the entry %s', (_case, span) => {
    expect(interruptionOf({ session: task, span, nowTime: '09:00' })).toBeNull()
  })

  it('Should leave a stopped task alone', () => {
    expect(
      interruptionOf({
        session: { ...task, running: false },
        span: meeting({ startTime: '08:30', endTime: '08:40' }),
        nowTime: '09:00',
      }),
    ).toBeNull()
  })
})
