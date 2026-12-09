import { describe, expect, it } from 'vitest'
import { nowTimeIn, todayIn } from '../../src/shared/domain/dates'
import {
  fromMinutes,
  toMinutes,
} from '../../src/features/time-entries/domain/entries'
import { registered } from './helpers'

interface Entry {
  id: string
  title: string
  startTime: string | null
  endTime: string | null
  durationMinutes: number
  running: boolean
  paused: boolean
  interrupted?: { title: string; from: string; to: string } | null
}

const zone = 'Europe/Warsaw'
const now = toMinutes(nowTimeIn(zone))
/** Godzina sprzed `minutes` minut (testy potrzebują godziny pracy za sobą). */
const ago = (minutes: number) => fromMinutes(now - minutes)
const hasRoom = now >= 70

async function withTaskTimer() {
  const account = await registered()
  const types =
    await account.apiClient.get<Array<{ id: string; kind: string }>>(
      '/task-types',
    )
  const typeId = (kind: string) =>
    types.body.find((taskType) => taskType.kind === kind)!.id
  const base = {
    projectId: null,
    link: null,
    workDate: todayIn(zone),
    note: null,
  }
  const timer = await account.apiClient.post<{ started: Entry }>(
    '/time-entries/timer',
    {
      ...base,
      taskTypeId: typeId('task'),
      title: 'PAY-7 Checkout',
      storyPoints: 2,
      startTime: ago(60),
      endTime: null,
      durationMinutes: 0,
      running: true,
    },
  )

  expect(timer.status).toBe(201)
  const meeting = (startTime: string, endTime: string) =>
    account.apiClient.post<Entry>('/time-entries', {
      ...base,
      taskTypeId: typeId('meeting'),
      title: 'Stand-up',
      storyPoints: null,
      startTime,
      endTime,
      durationMinutes: toMinutes(endTime) - toMinutes(startTime),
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
    const saved = await meeting(ago(30), ago(20))

    expect(saved.status).toBe(201)
    expect(saved.body.interrupted).toEqual({
      title: 'PAY-7 Checkout',
      from: ago(30),
      to: ago(20),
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
      [ago(60), ago(30), 30, false, false],
      [ago(20), null, 0, true, false],
    ])
    expect(task.at(0)!.id).toBe(timer.id)
  })

  it('Should pause the task for a meeting that is going on now, like a daily', async () => {
    const { apiClient, meeting, day, timer } = await withTaskTimer()
    const saved = await meeting(
      ago(5),
      fromMinutes(Math.min(now + 10, 24 * 60 - 1)),
    )

    expect(saved.status).toBe(201)
    expect(saved.body.interrupted).toMatchObject({
      title: 'PAY-7 Checkout',
      from: ago(5),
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
    ).toEqual([[timer.id, ago(5), 55, false, true]])
    const paused = await apiClient.get<Array<Entry>>('/time-entries/paused')

    expect(paused.body.map((entry) => entry.title)).toContain('PAY-7 Checkout')
  })

  it('Should not touch the timer for a meeting planned later today', async () => {
    const { meeting, day } = await withTaskTimer()
    const later = Math.min(now + 120, 24 * 60 - 31)
    const saved = await meeting(fromMinutes(later), fromMinutes(later + 30))

    expect(saved.body.interrupted).toBeNull()
    const task = (await day()).filter(
      (entry) => entry.title === 'PAY-7 Checkout',
    )

    expect(task.map((entry) => entry.running)).toEqual([true])
  })

  it('Should only move the timer start when the meeting began with it', async () => {
    const { meeting, day, timer } = await withTaskTimer()
    const saved = await meeting(ago(60), ago(50))

    expect(saved.body.interrupted).not.toBeNull()
    const task = (await day()).filter(
      (entry) => entry.title === 'PAY-7 Checkout',
    )

    expect(
      task.map((entry) => [entry.id, entry.startTime, entry.running]),
    ).toEqual([[timer.id, ago(50), true]])
  })

  it('Should leave the timer alone for an entry outside its time', async () => {
    const { meeting, day } = await withTaskTimer()
    const saved = await meeting(ago(70), ago(65))

    expect(saved.body.interrupted).toBeNull()
    const task = (await day()).filter(
      (entry) => entry.title === 'PAY-7 Checkout',
    )

    expect(task.map((entry) => [entry.startTime, entry.running])).toEqual([
      [ago(60), true],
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
        startTime: ago(60),
        endTime: ago(30),
        durationMinutes: 30,
        running: false,
      })

      expect(previous.status).toBe(201)
      const timer = await account.apiClient.post<{ started: Entry }>(
        '/time-entries/timer',
        {
          ...base,
          taskTypeId: typeId('task'),
          title: 'PAY-7 Checkout',
          storyPoints: 2,
          startTime: ago(30),
          endTime: null,
          durationMinutes: 0,
          running: true,
        },
      )
      const running = timer.body.started
      const moved = await account.apiClient.put<
        Entry & { trimmed: Array<{ id: string; endTime: string }> }
      >(`/time-entries/${running.id}`, {
        ...base,
        taskTypeId: typeId('task'),
        title: 'PAY-7 Checkout',
        storyPoints: 2,
        startTime: ago(45),
        endTime: null,
        durationMinutes: 0,
        running: true,
      })

      expect(moved.status).toBe(200)
      expect(moved.body.trimmed).toEqual([
        expect.objectContaining({ id: previous.body.id, endTime: ago(45) }),
      ])
      const day = await account.apiClient.get<Array<Entry>>(
        `/time-entries?date=${base.workDate}`,
      )
      const shortened = day.body.find((item) => item.id === previous.body.id)!

      expect(shortened).toMatchObject({
        startTime: ago(60),
        endTime: ago(45),
        durationMinutes: 15,
      })
    },
  )
})

async function withTwoTasks() {
  const account = await registered()
  const types =
    await account.apiClient.get<Array<{ id: string; kind: string }>>(
      '/task-types',
    )
  const typeId = (kind: string) =>
    types.body.find((taskType) => taskType.kind === kind)!.id
  const base = {
    projectId: null,
    link: null,
    workDate: todayIn(zone),
    note: null,
  }

  return { account, base, typeId }
}
