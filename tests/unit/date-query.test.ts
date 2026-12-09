import { describe, expect, it } from 'vitest'
import { parseDateQuery } from '../../src/shared/domain/date-query'

describe('parseDateQuery', () => {
  const today = '2026-11-26'

  it('Should understand words in both languages', () => {
    expect(parseDateQuery({ raw: 'yesterday', today })).toBe('2026-11-25')
    expect(parseDateQuery({ raw: 'Wczoraj', today })).toBe('2026-11-25')
    expect(parseDateQuery({ raw: 'dziś', today })).toBe('2026-11-26')
    expect(parseDateQuery({ raw: 'przedwczoraj', today })).toBe('2026-11-24')
  })
  it('Should read ISO and day.month dates, never the future', () => {
    expect(parseDateQuery({ raw: '2026-11-20', today })).toBe('2026-11-20')
    expect(parseDateQuery({ raw: '20.11', today })).toBe('2026-11-20')
    expect(parseDateQuery({ raw: '3.2.2026', today })).toBe('2026-02-03')
    expect(parseDateQuery({ raw: '20.12', today })).toBe('2025-12-20')
    expect(parseDateQuery({ raw: '2026-12-01', today })).toBeNull()
    expect(parseDateQuery({ raw: '31.02', today })).toBeNull()
    expect(parseDateQuery({ raw: 'PAY-142', today })).toBeNull()
  })
})
