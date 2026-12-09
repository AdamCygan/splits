import { describe, expect, it } from 'vitest'
import { trimNeighbours } from '../../src/features/time-entries/domain/entries'
import type { NeighbourEntry } from '../../src/features/time-entries/domain/entries'

const entry = (
  id: string,
  startTime: string | null,
  endTime: string | null,
  running = false,
): NeighbourEntry => ({ id, title: id, startTime, endTime, running })

describe('trim neighbours after editing entry times', () => {
  it('Should shorten the previous task when the start moves earlier', () => {
    const trimmed = trimNeighbours(
      { id: 'current', startTime: '09:30', endTime: '11:00' },
      [entry('previous', '09:00', '10:00'), entry('current', '10:00', '11:00')],
    )

    expect(trimmed).toEqual([
      {
        id: 'previous',
        title: 'previous',
        startTime: '09:00',
        endTime: '09:30',
        durationMinutes: 30,
      },
    ])
  })

  it('Should move the start of the next task when the end moves later', () => {
    const trimmed = trimNeighbours(
      { id: 'current', startTime: '09:00', endTime: '10:20' },
      [entry('next', '10:00', '11:00')],
    )

    expect(trimmed).toEqual([
      {
        id: 'next',
        title: 'next',
        startTime: '10:20',
        endTime: '11:00',
        durationMinutes: 40,
      },
    ])
  })

  it('Should leave entries that do not touch, are covered, untimed or running', () => {
    const trimmed = trimNeighbours(
      { id: 'current', startTime: '09:00', endTime: '12:00' },
      [
        entry('before', '08:00', '09:00'),
        entry('inside', '10:00', '10:30'),
        entry('around', '08:00', '13:00'),
        entry('untimed', null, null),
        entry('timer', '11:00', null, true),
      ],
    )

    expect(trimmed).toEqual([])
  })
})
