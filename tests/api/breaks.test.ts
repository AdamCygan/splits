import { describe, expect, it } from 'vitest'
import { addDays, todayIn } from '../../src/shared/domain/dates'
import { registered } from './helpers'
import type { IdKindBody, CodeBody } from './bodies'
import { ErrorReason } from '../../src/shared/domain/error-reason'

interface StartedBody {
  started: Entry
}

interface BreakPausedBody {
  break: Break
  paused: Entry | null
}

interface BreakResumedBody {
  break: Break
  resumed: Entry | null
}

interface BreakBody {
  break: Break
}

interface ResumedBody {
  resumed: Entry | null
}

interface Break {
  id: string
  workDate: string
  startTime: string | null
  endTime: string | null
  durationMinutes: number
  running: boolean
  resumeEntryId: string | null
}
interface Entry {
  id: string
  title: string
  running: boolean
  paused: boolean
}

async function withTimer() {
  const account = await registered()
  const types = await account.apiClient.get<Array<IdKindBody>>('/task-types')
  const timer = await account.apiClient.post<StartedBody>(
    '/time-entries/timer',
    {
      taskTypeId: types.body.find((taskType) => taskType.kind === 'meeting')!
        .id,
      projectId: null,
      title: 'Focus block',
      link: null,
      storyPoints: null,
      workDate: todayIn({ timeZone: 'Europe/Warsaw' }),
      startTime: '00:00',
      endTime: null,
      durationMinutes: 0,
      note: null,
      running: true,
    },
  )

  expect(timer.status).toBe(201)

  return { ...account, entry: timer.body.started }
}

describe('breaks', () => {
  it('Should pause the running task and resume it when the break ends', async () => {
    const { apiClient, entry } = await withTimer()
    const started = await apiClient.post<BreakPausedBody>('/breaks/start')

    expect(started.status).toBe(201)
    expect(started.body.break).toMatchObject({
      running: true,
      resumeEntryId: entry.id,
    })
    expect(started.body.paused).toMatchObject({ id: entry.id, running: false })
    expect(
      (await apiClient.get<Entry | null>('/time-entries/running')).body,
    ).toBeNull()
    expect(
      (await apiClient.get<Break | null>('/breaks/running')).body?.id,
    ).toBe(started.body.break.id)

    // Druga przerwa naraz nie ruszy.
    const twice = await apiClient.post<CodeBody>('/breaks/start')

    expect(twice.status).toBe(409)
    expect(twice.body.code).toBe(ErrorReason.BreakRunning)

    const ended = await apiClient.post<BreakResumedBody>(
      `/breaks/${started.body.break.id}/end`,
      { resume: true },
    )

    expect(ended.status).toBe(200)
    expect(ended.body.break).toMatchObject({
      running: false,
      durationMinutes: 1,
    })
    expect(ended.body.break.endTime).not.toBeNull()
    expect(ended.body.resumed).toMatchObject({
      title: 'Focus block',
      running: true,
    })
    expect(
      (await apiClient.get<Break | null>('/breaks/running')).body,
    ).toBeNull()
  })

  it('Should end the break when a task timer starts', async () => {
    const { apiClient, entry } = await withTimer()
    const started = await apiClient.post<BreakBody>('/breaks/start')

    expect(started.status).toBe(201)
    const resumed = await apiClient.post<StartedBody>(
      `/time-entries/${entry.id}/resume`,
    )

    expect(resumed.body.started.running).toBe(true)
    expect(
      (await apiClient.get<Break | null>('/breaks/running')).body,
    ).toBeNull()
    const day = await apiClient.get<Array<Break>>(
      `/breaks?date=${todayIn({ timeZone: 'Europe/Warsaw' })}`,
    )

    expect(day.body[0]).toMatchObject({ running: false, durationMinutes: 1 })
  })

  it('Should end a break without resuming the task', async () => {
    const { apiClient } = await withTimer()
    const started = await apiClient.post<BreakBody>('/breaks/start')
    const ended = await apiClient.post<ResumedBody>(
      `/breaks/${started.body.break.id}/end`,
      { resume: false },
    )

    expect(ended.body.resumed).toBeNull()
    expect(
      (await apiClient.get<Entry | null>('/time-entries/running')).body,
    ).toBeNull()
  })

  it('Should add a forgotten break, list the day and delete it', async () => {
    const { apiClient } = await registered()
    const today = todayIn({ timeZone: 'Europe/Warsaw' })
    const byTimes = await apiClient.post<Break>('/breaks', {
      workDate: today,
      startTime: '12:00',
      endTime: '12:25',
      durationMinutes: 1,
    })

    expect(byTimes.status).toBe(201)
    expect(byTimes.body.durationMinutes).toBe(25)
    const byDuration = await apiClient.post<Break>('/breaks', {
      workDate: today,
      startTime: null,
      endTime: null,
      durationMinutes: 10,
    })

    expect(byDuration.body.durationMinutes).toBe(10)

    const day = await apiClient.get<Array<Break>>(`/breaks?date=${today}`)

    expect(day.body.map((workBreak) => workBreak.durationMinutes)).toEqual([
      25, 10,
    ])

    const backwards = await apiClient.post('/breaks', {
      workDate: today,
      startTime: '13:00',
      endTime: '12:00',
      durationMinutes: 1,
    })

    expect(backwards.status).toBe(400)
    const future = await apiClient.post('/breaks', {
      workDate: addDays({ value: today, days: 1 }),
      startTime: null,
      endTime: null,
      durationMinutes: 10,
    })

    expect(future.status).toBe(400)

    const { apiClient: other } = await registered()

    expect((await other.del(`/breaks/${byDuration.body.id}`)).status).toBe(404)
    expect((await apiClient.del(`/breaks/${byDuration.body.id}`)).status).toBe(
      204,
    )
    expect(
      (await apiClient.get<Array<Break>>(`/breaks?date=${today}`)).body,
    ).toHaveLength(1)
  })

  it('Should correct a logged break by times or by duration', async () => {
    const { apiClient } = await registered()
    const workDate = todayIn({ timeZone: 'Europe/Warsaw' })
    const added = await apiClient.post<Break>('/breaks', {
      workDate,
      startTime: null,
      endTime: null,
      durationMinutes: 15,
    })
    const byTimes = await apiClient.patch<Break>(`/breaks/${added.body.id}`, {
      workDate,
      startTime: '12:00',
      endTime: '12:40',
      durationMinutes: 1,
    })

    expect(byTimes.status).toBe(200)
    expect(byTimes.body).toMatchObject({
      id: added.body.id,
      startTime: '12:00',
      endTime: '12:40',
      durationMinutes: 40,
    })
    const byDuration = await apiClient.patch<Break>(
      `/breaks/${added.body.id}`,
      { workDate, startTime: null, endTime: null, durationMinutes: 20 },
    )

    expect(byDuration.body).toMatchObject({
      startTime: null,
      endTime: null,
      durationMinutes: 20,
    })
    const backwards = await apiClient.patch(`/breaks/${added.body.id}`, {
      workDate,
      startTime: '13:00',
      endTime: '12:00',
      durationMinutes: 1,
    })

    expect(backwards.status).toBe(400)
    const list = await apiClient.get<Array<Break>>(`/breaks?date=${workDate}`)

    expect(list.body.map((workBreak) => workBreak.durationMinutes)).toEqual([
      20,
    ])
  })

  it('Should not edit a running break or a break of another user', async () => {
    const { apiClient } = await withTimer()
    const workDate = todayIn({ timeZone: 'Europe/Warsaw' })
    const started = await apiClient.post<BreakBody>('/breaks/start')
    const change = {
      workDate,
      startTime: null,
      endTime: null,
      durationMinutes: 5,
    }

    expect(
      (await apiClient.patch(`/breaks/${started.body.break.id}`, change))
        .status,
    ).toBe(409)
    const stranger = await registered()

    expect(
      (
        await stranger.apiClient.patch(
          `/breaks/${started.body.break.id}`,
          change,
        )
      ).status,
    ).toBe(404)
  })

  it('Should keep the daily break limit in the settings', async () => {
    const { apiClient } = await registered()
    const settings = await apiClient.get<Record<string, unknown>>('/settings')

    expect(settings.body.breakMinutes).toBe(30)
    const saved = await apiClient.put<Record<string, unknown>>('/settings', {
      ...settings.body,
      breakMinutes: 45,
    })

    expect(saved.body.breakMinutes).toBe(45)
    // Starszy klient bez pola: wraca domyślne 30, zamiast błędu.
    const { breakMinutes: _ignored, ...legacy } = saved.body
    const old = await apiClient.put<Record<string, unknown>>(
      '/settings',
      legacy,
    )

    expect(old.status).toBe(200)
    const tooMuch = await apiClient.put('/settings', {
      ...settings.body,
      breakMinutes: 600,
    })

    expect(tooMuch.status).toBe(400)
  })
})
