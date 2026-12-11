import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { database } from '#/server/db/client'
import { userSettings, users, workspaceSettings } from '#/server/db/schema'
import { outbox } from '#/server/email'
import { runReminders } from '#/server/reminders'
import { registered } from './helpers'
import type { ApiClient } from './helpers'
import { PlanCode } from '../../src/features/auth/data/dto'
import { Locale } from '../../src/i18n/config'
import type { IdBody } from './bodies'

interface RemindersProps {
  to: string
}

const reminders = (props: RemindersProps) => {
  const { to } = props

  return outbox.filter((email) => {
    const isReminderEmail =
      email.to === to && /Log today’s work/.test(email.subject)

    return isReminderEmail
  })
}

interface RemindAtProps {
  apiClient: ApiClient
  time: string
}

/** Przypomnienie ustawione bezpośrednio w bazie (z pominięciem blokady planu w API). */
async function remindAt(props: RemindAtProps) {
  const { apiClient, time } = props

  const me = await apiClient.get<IdBody>('/account')

  await database
    .update(userSettings)
    .set({ dailyReminderAt: time, timezone: 'UTC' })
    .where(eq(userSettings.userId, me.body.id))
  await database
    .update(workspaceSettings)
    .set({ workingDays: [0, 1, 2, 3, 4, 5, 6], workdayTargetMinutes: 480 })
    .where(eq(workspaceSettings.userId, me.body.id))

  return me.body.id
}

describe('daily reminder email', () => {
  it('Should come once a day after the set time when the day is not full', async () => {
    const { apiClient, email } = await registered({
      locale: Locale.En,
      pro: true,
    })

    await remindAt({ apiClient, time: '17:00' })

    // Przed godziną nic, po godzinie jeden e-mail, drugi raz tego dnia już nie.
    await runReminders({ now: new Date('2031-03-03T16:50:00Z') })
    expect(reminders({ to: email })).toHaveLength(0)
    await runReminders({ now: new Date('2031-03-03T17:05:00Z') })
    expect(reminders({ to: email })).toHaveLength(1)
    expect(reminders({ to: email })[0]!.text).toContain('0m of 8h')
    await runReminders({ now: new Date('2031-03-03T17:20:00Z') })
    expect(reminders({ to: email })).toHaveLength(1)

    // Kilka godzin po czasie (np. serwer stał) przypomnienie już nie przychodzi.
    await runReminders({ now: new Date('2031-03-04T23:30:00Z') })
    expect(reminders({ to: email })).toHaveLength(1)
  })

  it('Should not send reminders on the Free plan, even one set earlier', async () => {
    const { apiClient, email } = await registered()
    const id = await remindAt({ apiClient, time: '17:00' })

    await runReminders({ now: new Date('2031-03-05T17:05:00Z') })
    expect(reminders({ to: email })).toHaveLength(0)

    await database
      .update(users)
      .set({ plan: PlanCode.Pro })
      .where(eq(users.id, id))
    await runReminders({ now: new Date('2031-03-05T17:06:00Z') })
    expect(reminders({ to: email })).toHaveLength(1)
  })
})
