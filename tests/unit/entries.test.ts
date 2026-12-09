import { describe, expect, it } from 'vitest'
import type { TimeEntryInput } from '../../src/features/time-entries/data/dto'
import {
  elapsedSeconds,
  isFutureStart,
  minutesBetween,
  parseDuration,
  stoppedValues,
  validateEntry,
} from '../../src/features/time-entries/domain/entries'

const base: TimeEntryInput = {
  taskTypeId: 't',
  projectId: null,
  title: 'PAY-142 Payment gateway',
  link: null,
  storyPoints: 3,
  workDate: '2026-11-02',
  startTime: '09:15',
  endTime: '11:25',
  durationMinutes: 130,
  note: null,
  overtimeMinutes: null,
  overtimeNote: null,
  estimateMinutes: null,
  extensionMinutes: null,
  extensionNote: null,
  running: false,
}
const optional = {
  linkRequirement: 'optional',
  descriptionRequirement: 'optional',
  storyPointsRequirement: 'required',
} as const

describe('entries', () => {
  it('Should parse human durations', () => {
    expect(parseDuration({ raw: '90' })).toBe(90)
    expect(parseDuration({ raw: '1:30' })).toBe(90)
    expect(parseDuration({ raw: '1h 15m' })).toBe(75)
    expect(parseDuration({ raw: '1,5h' })).toBe(90)
    expect(parseDuration({ raw: '45 min' })).toBe(45)
    expect(parseDuration({ raw: 'soon' })).toBeNull()
  })
  it('Should measure a time range within a day', () => {
    expect(minutesBetween({ start: '09:15', end: '11:25' })).toBe(130)
    expect(minutesBetween({ start: '11:00', end: '10:00' })).toBeNull()
  })
  it('Should accept an entry with optional notes left empty', () => {
    expect(validateEntry({ input: base, type: optional })).toEqual([])
  })
  it('Should require notes and links when the work type says so', () => {
    const strict = {
      linkRequirement: 'required',
      descriptionRequirement: 'required',
      storyPointsRequirement: 'required',
    } as const

    expect(validateEntry({ input: base, type: strict })).toEqual([
      { field: 'link', code: 'required' },
      { field: 'note', code: 'required' },
    ])
    expect(
      validateEntry({
        input: {
          ...base,
          link: 'https://gitlab.com/a/-/merge_requests/1',
          note: 'Reviewed',
        },
        type: strict,
      }),
    ).toEqual([])
  })
  it('Should limit notes to 20 000 characters and check links and time', () => {
    expect(
      validateEntry({
        input: { ...base, note: 'x'.repeat(20_000) },
        type: optional,
      }),
    ).not.toContainEqual({ field: 'note', code: 'too_long' })
    expect(
      validateEntry({
        input: { ...base, note: 'x'.repeat(20_001) },
        type: optional,
      }),
    ).toContainEqual({ field: 'note', code: 'too_long' })
    expect(
      validateEntry({
        input: { ...base, link: 'gitlab.com/x' },
        type: optional,
      }),
    ).toContainEqual({ field: 'link', code: 'invalid_url' })
    expect(
      validateEntry({ input: { ...base, endTime: '09:00' }, type: optional }),
    ).toContainEqual({ field: 'time', code: 'time_order' })
    expect(
      validateEntry({
        input: { ...base, startTime: null, endTime: null, durationMinutes: 0 },
        type: optional,
      }),
    ).toContainEqual({ field: 'time', code: 'duration_range' })
  })

  it('Should follow the story point setting of the work type', () => {
    const noSp = { ...base, storyPoints: null }

    expect(validateEntry({ input: noSp, type: optional })).toEqual([
      { field: 'storyPoints', code: 'required' },
    ])
    const review = { ...optional, storyPointsRequirement: 'optional' } as const

    expect(validateEntry({ input: noSp, type: review })).toEqual([])
    expect(validateEntry({ input: base, type: review })).toEqual([])
    expect(
      validateEntry({ input: { ...base, storyPoints: 0 }, type: review }),
    ).toContainEqual({
      field: 'storyPoints',
      code: 'invalid',
    })
    const meeting = { ...optional, storyPointsRequirement: 'hidden' } as const

    expect(validateEntry({ input: noSp, type: meeting })).toEqual([])
    expect(validateEntry({ input: base, type: meeting })).toContainEqual({
      field: 'storyPoints',
      code: 'invalid',
    })
  })

  it('Should accept a running timer without an end time', () => {
    const timer = { ...base, endTime: null, durationMinutes: 0, running: true }

    expect(validateEntry({ input: timer, type: optional })).toEqual([])
    expect(
      validateEntry({ input: { ...timer, startTime: null }, type: optional }),
    ).toContainEqual({ field: 'time', code: 'invalid' })
    expect(isFutureStart({ startTime: '12:00', nowTime: '11:59' })).toBe(true)
    expect(isFutureStart({ startTime: '11:59', nowTime: '11:59' })).toBe(false)
  })
  it('Should compute values when a timer stops', () => {
    const entry = {
      workDate: '2026-11-02',
      startTime: '09:15',
      startedAt: '2026-11-02T08:15:00.000Z',
    }

    expect(
      stoppedValues({ entry, today: '2026-11-02', nowTime: '11:25' }),
    ).toEqual({
      running: false,
      startTime: '09:15',
      endTime: '11:25',
      durationMinutes: 130,
    })
    // zatrzymany w tej samej minucie: minimum 1 minuta
    expect(
      stoppedValues({ entry, today: '2026-11-02', nowTime: '09:15' }),
    ).toMatchObject({
      endTime: '09:16',
      durationMinutes: 1,
    })
    // po północy zostaje sam czas trwania
    const after = stoppedValues({
      entry,
      today: '2026-11-03',
      nowTime: '00:30',
      now: new Date('2026-11-02T23:30:00.000Z'),
    })

    expect(after).toEqual({
      running: false,
      startTime: null,
      endTime: null,
      durationMinutes: 915,
    })
    expect(
      elapsedSeconds({
        startedAt: '2026-11-02T08:15:00.000Z',
        now: Date.parse('2026-11-02T08:16:05.000Z'),
      }),
    ).toBe(65)
  })
})
