import { describe, expect, it } from 'vitest'
import { addDays, todayIn } from '../../src/shared/domain/dates'
import { ErrorReason } from '../../src/shared/domain/error-reason'
import { WorkSessionKind } from '../../src/features/work-time/data/dto'
import type { WorkSession } from '../../src/features/work-time/data/dto'
import type { UserSettings } from '../../src/features/settings/data/dto'
import { registered } from './helpers'
import type { CodeBody } from './bodies'

const ZONE = 'Europe/Warsaw'

describe('work sessions', () => {
  it('Should start and end the workday, one running at a time', async () => {
    const { apiClient } = await registered()
    const started = await apiClient.post<WorkSession>('/work-sessions/start')

    expect(started.status).toBe(201)
    expect(started.body.running).toBe(true)
    expect(started.body.endTime).toBeNull()
    expect(started.body.workDate).toBe(todayIn({ timeZone: ZONE }))
    expect(
      (await apiClient.get<WorkSession | null>('/work-sessions/running')).body
        ?.id,
    ).toBe(started.body.id)

    const twice = await apiClient.post<CodeBody>('/work-sessions/start')

    expect(twice.status).toBe(409)
    expect(twice.body.code).toBe(ErrorReason.WorkSessionRunning)

    const changeRunning = await apiClient.patch(
      `/work-sessions/${started.body.id}`,
      { workDate: started.body.workDate, startTime: '08:00', endTime: '09:00' },
    )

    expect(changeRunning.status).toBe(409)

    const ended = await apiClient.post<WorkSession>(
      `/work-sessions/${started.body.id}/end`,
    )

    expect(ended.body.running).toBe(false)
    expect(ended.body.endTime).not.toBeNull()
    expect(
      (await apiClient.get<WorkSession | null>('/work-sessions/running')).body,
    ).toBeNull()
  })

  it('Should add, correct, list and delete a forgotten workday', async () => {
    const { apiClient } = await registered()
    const yesterday = addDays({ value: todayIn({ timeZone: ZONE }), days: -1 })
    const added = await apiClient.post<WorkSession>('/work-sessions', {
      workDate: yesterday,
      startTime: '13:00',
      endTime: '17:00',
    })

    expect(added.status).toBe(201)
    await apiClient.post('/work-sessions', {
      workDate: yesterday,
      startTime: '08:00',
      endTime: '12:00',
    })

    const corrected = await apiClient.patch<WorkSession>(
      `/work-sessions/${added.body.id}`,
      { workDate: yesterday, startTime: '12:30', endTime: '17:00' },
    )

    expect(corrected.body.startTime).toBe('12:30')

    const day = await apiClient.get<Array<WorkSession>>(
      `/work-sessions?date=${yesterday}`,
    )

    expect(
      day.body.map((session) => `${session.startTime}-${session.endTime}`),
    ).toEqual(['08:00-12:00', '12:30-17:00'])

    const backwards = await apiClient.post('/work-sessions', {
      workDate: yesterday,
      startTime: '17:00',
      endTime: '16:00',
    })

    expect(backwards.status).toBe(400)

    const future = await apiClient.post('/work-sessions', {
      workDate: addDays({ value: yesterday, days: 2 }),
      startTime: '08:00',
      endTime: '09:00',
    })

    expect(future.status).toBe(400)

    const { apiClient: other } = await registered()

    expect((await other.del(`/work-sessions/${added.body.id}`)).status).toBe(
      404,
    )
    expect(
      (await apiClient.del(`/work-sessions/${added.body.id}`)).status,
    ).toBe(204)
  })

  it('Should keep work time tracking off until the setting is on', async () => {
    const { apiClient } = await registered()
    const before = await apiClient.get<UserSettings>('/settings')

    expect(before.body.trackWorkTime).toBe(false)

    const saved = await apiClient.put<UserSettings>('/settings', {
      ...before.body,
      trackWorkTime: true,
    })

    expect(saved.body.trackWorkTime).toBe(true)
    expect(
      (await apiClient.get<UserSettings>('/settings')).body.trackWorkTime,
    ).toBe(true)
  })

  it('Should keep fixed work hours only as a start with a later end', async () => {
    const { apiClient } = await registered()
    const before = (await apiClient.get<UserSettings>('/settings')).body

    expect(before.workStart).toBeNull()

    const saved = await apiClient.put<UserSettings>('/settings', {
      ...before,
      workStart: '09:00',
      workEnd: '17:00',
    })

    expect(saved.body.workEnd).toBe('17:00')

    const onlyStart = await apiClient.put('/settings', {
      ...before,
      workStart: '09:00',
      workEnd: null,
    })
    const backwards = await apiClient.put('/settings', {
      ...before,
      workStart: '17:00',
      workEnd: '09:00',
    })

    expect(onlyStart.status).toBe(400)
    expect(backwards.status).toBe(400)
  })

  it('Should store overtime separately from regular hours', async () => {
    const { apiClient } = await registered()
    const yesterday = addDays({ value: todayIn({ timeZone: ZONE }), days: -1 })
    const overtime = await apiClient.post<WorkSession>('/work-sessions', {
      kind: WorkSessionKind.Overtime,
      workDate: yesterday,
      startTime: '17:00',
      endTime: '18:30',
    })
    const regular = await apiClient.post<WorkSession>('/work-sessions', {
      workDate: yesterday,
      startTime: '09:00',
      endTime: '17:00',
    })

    expect(overtime.body.kind).toBe(WorkSessionKind.Overtime)
    expect(regular.body.kind).toBe(WorkSessionKind.Regular)

    const longer = await apiClient.patch<WorkSession>(
      `/work-sessions/${overtime.body.id}`,
      {
        kind: WorkSessionKind.Overtime,
        workDate: yesterday,
        startTime: '17:00',
        endTime: '19:00',
      },
    )

    expect(longer.body.endTime).toBe('19:00')
  })
})
