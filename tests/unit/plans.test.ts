import { describe, expect, it } from 'vitest'
import {
  FREE_LIMITS,
  freeUsage,
  PRO_PRICES,
  hasProAccess,
  isBillingInterval,
  plans,
  renewalDate,
  yearlyFreeMonths,
  BillingInterval,
} from '../../src/features/billing/domain/plans'
import { PlanCode } from '../../src/features/auth/data/dto'

interface IsoDateProps {
  date: Date
}

const isoDate = (props: IsoDateProps) => {
  const { date } = props

  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

describe('pricing', () => {
  it('Should offer only Free and Pro', () => {
    expect(plans.map((plan) => plan.id)).toEqual([PlanCode.Free, PlanCode.Pro])
  })

  it('Should charge $6 a month or $60 a year, two months free', () => {
    expect(PRO_PRICES).toEqual({ month: 6, year: 60 })
    expect(yearlyFreeMonths()).toBe(2)
  })

  it('Should keep the Free plan tightly limited', () => {
    expect(FREE_LIMITS).toEqual({
      historyDays: 3,
      customWorkTypes: 0,
      workspaces: 1,
      projects: 1,
      quickTemplates: 2,
      statuses: 4,
    })
  })

  it.each<[unknown, boolean]>([
    [BillingInterval.Month, true],
    [BillingInterval.Year, true],
    ['week', false],
    [undefined, false],
  ])('Should tell whether %s is a billing interval', (value, expected) => {
    expect(isBillingInterval(value)).toBe(expected)
  })

  it.each<[string, Parameters<typeof hasProAccess>[0]['user'], boolean]>([
    ['free', { plan: PlanCode.Free, roles: 1 }, false],
    ['pro', { plan: PlanCode.Pro, roles: 1 }, true],
    ['lifetime', { plan: PlanCode.Lifetime, roles: 1 }, true],
    ['admin', { plan: PlanCode.Free, roles: 5 }, true],
  ])('Should decide Pro access for a %s account', (_unused, user, expected) => {
    expect(hasProAccess({ user })).toBe(expected)
  })
})

describe('renewal date', () => {
  it.each<[string, BillingInterval, string, string]>([
    ['a month later', BillingInterval.Month, '2026-11-27', '2026-12-27'],
    ['across the new year', BillingInterval.Month, '2026-12-15', '2027-01-15'],
    [
      'on the last day of a shorter month',
      BillingInterval.Month,
      '2027-01-31',
      '2027-02-28',
    ],
    ['a year later', BillingInterval.Year, '2026-11-27', '2027-11-27'],
    [
      'on 28 February after a leap day',
      BillingInterval.Year,
      '2028-02-29',
      '2029-02-28',
    ],
  ])('Should renew %s', (_unused, interval, from, expected) => {
    expect(
      isoDate({
        date: renewalDate({ interval, from: new Date(`${from}T12:00:00`) }),
      }),
    ).toBe(expected)
  })
})

describe('free plan usage', () => {
  it('Should show how much of each Free limit is used', () => {
    expect(
      freeUsage({
        counts: {
          projects: 1,
          quickTemplates: 1,
          statuses: 4,
          customWorkTypes: 0,
        },
      }),
    ).toEqual([
      { key: 'projects', used: 1, limit: 1, full: true },
      { key: 'quickTemplates', used: 1, limit: 2, full: false },
      { key: 'statuses', used: 4, limit: 4, full: true },
      { key: 'customWorkTypes', used: 0, limit: 0, full: true },
    ])
  })
})
