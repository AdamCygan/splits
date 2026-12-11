import { describe, expect, it } from 'vitest'
import { nowTimeIn, todayIn } from '../../src/shared/domain/dates'
import {
  fromMinutes,
  toMinutes,
} from '../../src/features/time-entries/domain/entries'
import { registered } from './helpers'
import { WorkKind } from '../../src/features/task-types/domain/work-types'
import type { IdKindBody } from './bodies'

interface StartedBody {
  started: Entry
}

interface TrimmedEntry {
  id: string
  endTime: string
}

interface MovedBody extends Entry {
  trimmed: Array<TrimmedEntry>
}

interface InterruptedEntry {
  title: string
  from: string
  to: string
}

interface Entry {
  id: string
  title: string
  startTime: string | null
  endTime: string | null
  durationMinutes: number
  running: boolean
  paused: boolean
  interrupted?: InterruptedEntry | null
}

const zone = 'Europe/Warsaw'
const now = toMinutes({ time: nowTimeIn({ timeZone: zone }) })

interface AgoProps {
  minutes: number
}

/** Godzina sprzed `minutes` minut (testy potrzebują godziny pracy za sobą). */
const ago = (props: AgoProps) => {
  const { minutes } = props

  return fromMinutes({ minutes: now - minutes })
}

const hasRoom = now >= 70
/** Spotkanie „później dziś” potrzebuje co najmniej godziny przed północą. */
const hasTimeLeftToday = now + 60 <= 24 * 60 - 31

async function withTaskTimer() {
  const account = await registered()
  const types = await account.apiClient.get<Array<IdKindBody>>('/task-types')

  interface TypeIdProps {
    kind: string
  }

  const typeId = (props: TypeIdProps) => {
    const { kind } = props

    return types.body.find((taskType) => taskType.kind === kind)!.id
  }

  const base = {
    projectId: null,
    link: null,
    workDate: todayIn({ timeZone: zone }),
    note: null,
  }
  const timer = await account.apiClient.post<StartedBody>(
    '/time-entries/timer',
    {
      ...base,
      taskTypeId: typeId({ kind: WorkKind.Task }),
      title: 'PAY-7 Checkout',
      storyPoints: 2,
      startTime: ago({ minutes: 60 }),
      endTime: null,
      durationMinutes: 0,
      running: true,
    },
  )

  expect(timer.status).toBe(201)
  const meeting = (startTime: string, endTime: string) =>
    account.apiClient.post<Entry>('/time-entries', {
      ...base,
      taskTypeId: typeId({ kind: WorkKind.Meeting }),
      title: 'Stand-up',
      storyPoints: null,
      startTime,
      endTime,
      durationMinutes:
        toMinutes({ time: endTime }) - toMinutes({ time: startTime }),
      running: false,
    })
  const day = async () =>
    (
      await account.apiClient.get<Array<Entry>>(
        `/time-entries?date=${base.workDate}`,
      )
    ).body

  return { ...account, timer: timer.body.started, meeting, day }
}

describe.skipIf(!hasRoom)('entry logged during a running timer', () => {
  it('Should pause the running task for the meeting and keep it running after', async () => {
    const { meeting, day, timer } = await withTaskTimer()
    const saved = await meeting(ago({ minutes: 30 }), ago({ minutes: 20 }))

    expect(saved.status).toBe(201)
    expect(saved.body.interrupted).toEqual({
      title: 'PAY-7 Checkout',
      from: ago({ minutes: 30 }),
      to: ago({ minutes: 20 }),
      resumed: true,
    })
    const task = (await day())
      .filter((entry) => entry.title === 'PAY-7 Checkout')
      .sort((left, right) => left.startTime!.localeCompare(right.startTime!))

    expect(
      task.map((entry) => [
        entry.startTime,
        entry.endTime,
        entry.durationMinutes,
        entry.running,
        entry.paused,
      ]),
    ).toEqual([
      [ago({ minutes: 60 }), ago({ minutes: 30 }), 30, false, false],
      [ago({ minutes: 20 }), null, 0, true, false],
    ])
    expect(task.at(0)!.id).toBe(timer.id)
  })

  it('Should pause the task for a meeting that is going on now, like a daily', async () => {
    const { apiClient, meeting, day, timer } = await withTaskTimer()
    const saved = await meeting(
      ago({ minutes: 5 }),
      fromMinutes({ minutes: Math.min(now + 10, 24 * 60 - 1) }),
    )

    expect(saved.status).toBe(201)
    expect(saved.body.interrupted).toMatchObject({
      title: 'PAY-7 Checkout',
      from: ago({ minutes: 5 }),
      resumed: false,
    })
    const task = (await day()).filter(
      (entry) => entry.title === 'PAY-7 Checkout',
    )

    expect(
      task.map((entry) => [
        entry.id,
        entry.endTime,
        entry.durationMinutes,
        entry.running,
        entry.paused,
      ]),
    ).toEqual([[timer.id, ago({ minutes: 5 }), 55, false, true]])
    const paused = await apiClient.get<Array<Entry>>('/time-entries/paused')

    expect(paused.body.map((entry) => entry.title)).toContain('PAY-7 Checkout')
  })

  it.runIf(hasTimeLeftToday)(
    'Should not touch the timer for a meeting planned later today',
    async () => {
      const { meeting, day } = await withTaskTimer()
      const later = Math.min(now + 120, 24 * 60 - 31)
      const saved = await meeting(
        fromMinutes({ minutes: later }),
        fromMinutes({ minutes: later + 30 }),
      )

      expect(saved.body.interrupted).toBeNull()
      const task = (await day()).filter(
        (entry) => entry.title === 'PAY-7 Checkout',
      )

      expect(task.map((entry) => entry.running)).toEqual([true])
    },
  )

  it('Should only move the timer start when the meeting began with it', async () => {
    const { meeting, day, timer } = await withTaskTimer()
    const saved = await meeting(ago({ minutes: 60 }), ago({ minutes: 50 }))

    expect(saved.body.interrupted).not.toBeNull()
    const task = (await day()).filter(
      (entry) => entry.title === 'PAY-7 Checkout',
    )

    expect(
      task.map((entry) => [entry.id, entry.startTime, entry.running]),
    ).toEqual([[timer.id, ago({ minutes: 50 }), true]])
  })

  it('Should leave the timer alone for an entry outside its time', async () => {
    const { meeting, day } = await withTaskTimer()
    const saved = await meeting(ago({ minutes: 70 }), ago({ minutes: 65 }))

    expect(saved.body.interrupted).toBeNull()
    const task = (await day()).filter(
      (entry) => entry.title === 'PAY-7 Checkout',
    )

    expect(task.map((entry) => [entry.startTime, entry.running])).toEqual([
      [ago({ minutes: 60 }), true],
    ])
  })
})

describe('editing entry times', () => {
  it.runIf(hasRoom)(
    'Should shorten the previous task when the running one starts earlier',
    async () => {
      const { account, base, typeId } = await withTwoTasks()
      const previous = await account.apiClient.post<Entry>('/time-entries', {
        ...base,
        taskTypeId: typeId('task'),
        title: 'PAY-6 Refunds',
        storyPoints: 1,
        startTime: ago({ minutes: 60 }),
        endTime: ago({ minutes: 30 }),
        durationMinutes: 30,
        running: false,
      })

      expect(previous.status).toBe(201)
      const timer = await account.apiClient.post<StartedBody>(
        '/time-entries/timer',
        {
          ...base,
          taskTypeId: typeId('task'),
          title: 'PAY-7 Checkout',
          storyPoints: 2,
          startTime: ago({ minutes: 30 }),
          endTime: null,
          durationMinutes: 0,
          running: true,
        },
      )
      const running = timer.body.started
      const moved = await account.apiClient.put<MovedBody>(
        `/time-entries/${running.id}`,
        {
          ...base,
          taskTypeId: typeId('task'),
          title: 'PAY-7 Checkout',
          storyPoints: 2,
          startTime: ago({ minutes: 45 }),
          endTime: null,
          durationMinutes: 0,
          running: true,
        },
      )

      expect(moved.status).toBe(200)
      expect(moved.body.trimmed).toEqual([
        expect.objectContaining({
          id: previous.body.id,
          endTime: ago({ minutes: 45 }),
        }),
      ])
      const day = await account.apiClient.get<Array<Entry>>(
        `/time-entries?date=${base.workDate}`,
      )
      const shortened = day.body.find((item) => item.id === previous.body.id)!

      expect(shortened).toMatchObject({
        startTime: ago({ minutes: 60 }),
        endTime: ago({ minutes: 45 }),
        durationMinutes: 15,
      })
    },
  )
})

async function withTwoTasks() {
  const account = await registered()
  const types = await account.apiClient.get<Array<IdKindBody>>('/task-types')
  const typeId = (kind: string) =>
    types.body.find((taskType) => taskType.kind === kind)!.id
  const base = {
    projectId: null,
    link: null,
    workDate: todayIn({ timeZone: zone }),
    note: null,
  }

  return { account, base, typeId }
}
