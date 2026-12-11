import { describe, expect, it } from 'vitest'
import { registered } from './helpers'
import { Locale } from '../../src/i18n/config'

interface TaskType {
  id: string
  kind: string
  name: string
  defaultTitle: string
  [field: string]: unknown
}

const editable = (props: TaskType) => {
  const {
    id: _id,
    kind: _kind,
    isSystem: _system,
    sortOrder: _order,
    archivedAt: _archived,
    ...input
  } = props

  return input
}

describe('Work type default title', () => {
  it('Should save the default title of a built-in type and start empty', async () => {
    const { apiClient } = await registered({ locale: Locale.En })
    const types = (await apiClient.get<Array<TaskType>>('/task-types')).body
    const review = types.find((type) => type.kind === 'code_review')!

    expect(review.defaultTitle).toBe('')

    const saved = await apiClient.put<TaskType>(`/task-types/${review.id}`, {
      ...editable(review),
      defaultTitle: '  Code review  ',
    })

    expect(saved.status).toBe(200)
    expect(saved.body.defaultTitle).toBe('Code review')

    const again = (await apiClient.get<Array<TaskType>>('/task-types')).body

    expect(again.find((type) => type.id === review.id)!.defaultTitle).toBe(
      'Code review',
    )
  })

  it('Should reject a default title longer than an entry title', async () => {
    const { apiClient } = await registered({ locale: Locale.En })
    const types = (await apiClient.get<Array<TaskType>>('/task-types')).body
    const review = types.find((type) => type.kind === 'code_review')!
    const tooLong = await apiClient.put(`/task-types/${review.id}`, {
      ...editable(review),
      defaultTitle: 'x'.repeat(201),
    })

    expect(tooLong.status).toBe(400)
  })
})
