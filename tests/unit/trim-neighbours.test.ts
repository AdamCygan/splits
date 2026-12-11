import { describe, expect, it } from 'vitest'
import { trimNeighbours } from '../../src/features/time-entries/domain/entries'
import type { NeighbourEntry } from '../../src/features/time-entries/domain/entries'

interface EntryProps {
  id: string
  startTime: string | null
  endTime: string | null
  running?: boolean
}

const entry = (props: EntryProps): NeighbourEntry => {
  const { id, startTime, endTime, running = false } = props

  return {
    id,
    title: id,
    startTime,
    endTime,
    running,
  }
}

describe('trim neighbours after editing entry times', () => {
  it('Should shorten the previous task when the start moves earlier', () => {
    const trimmed = trimNeighbours({
      edited: { id: 'current', startTime: '09:30', endTime: '11:00' },
      neighbours: [
        entry({ id: 'previous', startTime: '09:00', endTime: '10:00' }),
        entry({ id: 'current', startTime: '10:00', endTime: '11:00' }),
      ],
    })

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
    const trimmed = trimNeighbours({
      edited: { id: 'current', startTime: '09:00', endTime: '10:20' },
      neighbours: [entry({ id: 'next', startTime: '10:00', endTime: '11:00' })],
    })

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
    const trimmed = trimNeighbours({
      edited: { id: 'current', startTime: '09:00', endTime: '12:00' },
      neighbours: [
        entry({ id: 'before', startTime: '08:00', endTime: '09:00' }),
        entry({ id: 'inside', startTime: '10:00', endTime: '10:30' }),
        entry({ id: 'around', startTime: '08:00', endTime: '13:00' }),
        entry({ id: 'untimed', startTime: null, endTime: null }),
        entry({
          id: 'timer',
          startTime: '11:00',
          endTime: null,
          running: true,
        }),
      ],
    })

    expect(trimmed).toEqual([])
  })
})
