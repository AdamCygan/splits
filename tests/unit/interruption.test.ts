import { describe, expect, it } from 'vitest'
import { interruptionOf } from '../../src/features/time-entries/domain/entries'

const task = { workDate: '2026-12-03', startTime: '07:00', running: true }
const meeting = (startTime: string | null, endTime: string | null) => ({
  workDate: '2026-12-03',
  startTime,
  endTime,
})

describe('entry logged during a running timer', () => {
  it('Should pause the task for the meeting and continue from its end', () => {
    expect(interruptionOf(task, meeting('08:30', '08:40'), '09:00')).toEqual({
      before: { startTime: '07:00', endTime: '08:30', durationMinutes: 90 },
      resumeAt: '08:40',
    })
  })

  it('Should only move the start when the meeting began with the timer', () => {
    expect(interruptionOf(task, meeting('07:00', '07:15'), '09:00')).toEqual({
      before: null,
      resumeAt: '07:15',
    })
  })

  it.each([
    ['starts before the timer', meeting('06:50', '07:10')],
    ['ends after now', meeting('08:50', '09:10')],
    ['has no set hours', meeting(null, null)],
    [
      'is on another day',
      { ...meeting('08:30', '08:40'), workDate: '2026-12-02' },
    ],
  ])('Should leave the timer alone when the entry %s', (_case, span) => {
    expect(interruptionOf(task, span, '09:00')).toBeNull()
  })

  it('Should leave a stopped task alone', () => {
    expect(
      interruptionOf(
        { ...task, running: false },
        meeting('08:30', '08:40'),
        '09:00',
      ),
    ).toBeNull()
  })
})
