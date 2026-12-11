import { describe, expect, it } from 'vitest'
import {
  dayPoints,
  ScalePreset,
  scalePresets,
} from '../../src/features/story-points/domain/sp-scale'

const fibonacci = scalePresets[ScalePreset.Fibonacci]

describe('story points done in a day', () => {
  it('Should count the time worked on each task, not the whole task estimate', () => {
    const tasks = [
      { storyPoints: 5, minutes: 90 },
      { storyPoints: 5, minutes: 90 },
    ]

    expect(dayPoints({ tasks, scale: fibonacci })).toBe(4)
  })

  it('Should not count more than the task has', () => {
    expect(
      dayPoints({
        tasks: [{ storyPoints: 2, minutes: 600 }],
        scale: fibonacci,
      }),
    ).toBe(2)
  })

  it('Should skip tasks without story points or time', () => {
    const tasks = [
      { storyPoints: null, minutes: 60 },
      { storyPoints: 3, minutes: 0 },
      { storyPoints: 1, minutes: 20 },
    ]

    expect(dayPoints({ tasks, scale: fibonacci })).toBe(0.5)
  })

  it('Should fall back to task story points without a scale', () => {
    expect(
      dayPoints({ tasks: [{ storyPoints: 5, minutes: 90 }], scale: [] }),
    ).toBe(5)
  })
})
