import { describe, expect, it } from 'vitest'
import { registered, registeredAdmin } from './helpers'
import { FeedbackKind } from '../../src/features/feedback/domain/feedback'
import type { CodeBody } from './bodies'
import { ErrorReason } from '../../src/shared/domain/error-reason'

interface AsciiProps {
  text: string
}

const ascii = (props: AsciiProps) => {
  const { text } = props

  return [...text].map((char) => char.charCodeAt(0))
}

interface Be32Props {
  value: number
}

const be32 = (props: Be32Props) => {
  const { value } = props

  return [
    (value >>> 24) & 0xff,
    (value >>> 16) & 0xff,
    (value >>> 8) & 0xff,
    value & 0xff,
  ]
}

interface ChunkProps {
  name: string
  data: Array<number>
}

const chunk = (props: ChunkProps) => {
  const { name, data } = props

  return [
    ...be32({ value: data.length }),
    ...ascii({ text: name }),
    ...data,
    0,
    0,
    0,
    0,
  ]
}

interface PngProps {
  width?: number
  height?: number
}

/** Najmniejszy „PNG” dla parsera nagłówków: IHDR, tekst z autorem, dane i koniec. */
const png = (props: PngProps = {}) => {
  const { width = 1280, height = 800 } = props

  return Uint8Array.from([
    0x89,
    0x50,
    0x4e,
    0x47,
    0x0d,
    0x0a,
    0x1a,
    0x0a,
    ...chunk({
      name: 'IHDR',
      data: [
        ...be32({ value: width }),
        ...be32({ value: height }),
        8,
        6,
        0,
        0,
        0,
      ],
    }),
    ...chunk({ name: 'tEXt', data: ascii({ text: 'Author\0Jan Kowalski' }) }),
    ...chunk({ name: 'IDAT', data: [1, 2, 3] }),
    ...chunk({ name: 'IEND', data: [] }),
  ])
}

interface Screenshot {
  id: string
  contentType: string
  width: number
  height: number
}
interface Report {
  id: string
  screenshots: Array<Screenshot>
}

async function reported() {
  const account = await registered()
  const sent = await account.apiClient.post<Report>('/feedback', {
    kind: FeedbackKind.Bug,
    message: 'The timer stops when I switch tabs.',
    page: '/app',
    userAgent: null,
  })

  expect(sent.status).toBe(201)

  return { ...account, reportId: sent.body.id }
}

describe('screenshots in bug reports', () => {
  it('Should attach a screenshot without its metadata and show it to the author and admins only', async () => {
    const { apiClient, reportId } = await reported()
    const added = await apiClient.post<Screenshot>(
      `/feedback/${reportId}/screenshots`,
      png(),
    )

    expect(added.status).toBe(201)
    expect(added.body).toMatchObject({
      contentType: 'image/png',
      width: 1280,
      height: 800,
    })
    const mine = await apiClient.get<Array<Report>>('/feedback')

    expect(mine.body.at(0)!.screenshots.map((shot) => shot.id)).toEqual([
      added.body.id,
    ])

    const path = `/feedback/${reportId}/screenshots/${added.body.id}`
    const image = await apiClient.get<Uint8Array>(path)

    expect(image.status).toBe(200)
    expect(image.headers.get('content-type')).toBe('image/png')
    expect(image.headers.get('content-security-policy')).toContain('sandbox')
    expect(image.headers.get('x-content-type-options')).toBe('nosniff')
    expect(String.fromCharCode(...image.body)).not.toContain('Kowalski')

    const stranger = await registered()

    expect((await stranger.apiClient.get(path)).status).toBe(404)
    expect(
      (
        await stranger.apiClient.post(
          `/feedback/${reportId}/screenshots`,
          png(),
        )
      ).status,
    ).toBe(404)

    const admin = await registeredAdmin()
    const seen = await admin.apiClient.get<Uint8Array>(`/admin${path}`)

    expect(seen.status).toBe(200)
  })

  it.each([
    [
      'an HTML page',
      Uint8Array.from(
        ascii({ text: '<html><script>alert(1)</script></html>' }),
      ),
      ErrorReason.FeedbackScreenshotType,
    ],
    [
      'an SVG with a script',
      Uint8Array.from(
        ascii({
          text: '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>',
        }),
      ),
      ErrorReason.FeedbackScreenshotType,
    ],
    [
      'an image bomb',
      png({ width: 8000, height: 8000 }),
      ErrorReason.FeedbackScreenshotDimensions,
    ],
    ['an empty file', new Uint8Array(), ErrorReason.FeedbackScreenshotSize],
  ])('Should refuse %s', async (_name, bytes, reason) => {
    const { apiClient, reportId } = await reported()
    const refused = await apiClient.post<CodeBody>(
      `/feedback/${reportId}/screenshots`,
      bytes,
    )

    expect(refused.status).toBe(400)
    expect(refused.body.code).toBe(reason)
  })

  it('Should take at most three screenshots per report', async () => {
    const { apiClient, reportId } = await reported()
    const statuses = []

    for (const _attempt of [1, 2, 3]) {
      statuses.push(
        (await apiClient.post(`/feedback/${reportId}/screenshots`, png()))
          .status,
      )
    }

    expect(statuses).toEqual([201, 201, 201])
    const fourth = await apiClient.post<CodeBody>(
      `/feedback/${reportId}/screenshots`,
      png(),
    )

    expect(fourth.status).toBe(409)
    expect(fourth.body.code).toBe(ErrorReason.FeedbackScreenshotLimit)
  })
})
