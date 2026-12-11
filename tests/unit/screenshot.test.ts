import { describe, expect, it } from 'vitest'
import {
  fittedSize,
  inspectScreenshot,
  screenshotProblem,
  stripScreenshotMetadata,
  ScreenshotType,
  ScreenshotProblem,
} from '../../src/features/feedback/domain/screenshot'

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

interface Be16Props {
  value: number
}

const be16 = (props: Be16Props) => {
  const { value } = props

  return [(value >>> 8) & 0xff, value & 0xff]
}

interface PngChunkProps {
  name: string
  data: Array<number>
}

/** Fragment PNG: długość, nazwa, dane i (nieliczone tu) CRC. */
const pngChunk = (props: PngChunkProps) => {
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
  width: number
  height: number
  extra?: Array<number>
}

const png = (props: PngProps) => {
  const { width, height, extra = [] } = props

  return Uint8Array.from([
    0x89,
    0x50,
    0x4e,
    0x47,
    0x0d,
    0x0a,
    0x1a,
    0x0a,
    ...pngChunk({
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
    ...extra,
    ...pngChunk({ name: 'IDAT', data: [1, 2, 3] }),
    ...pngChunk({ name: 'IEND', data: [] }),
  ])
}

interface JpegSegmentProps {
  marker: number
  data: Array<number>
}

const jpegSegment = (props: JpegSegmentProps) => {
  const { marker, data } = props

  return [0xff, marker, ...be16({ value: data.length + 2 }), ...data]
}

interface JpegProps {
  width: number
  height: number
}

const jpeg = (props: JpegProps) => {
  const { width, height } = props

  return Uint8Array.from([
    0xff,
    0xd8,
    ...jpegSegment({ marker: 0xe0, data: ascii({ text: 'JFIF\0' }) }),
    ...jpegSegment({
      marker: 0xe1,
      data: ascii({ text: 'Exif\0\0GPS 52.2297N 21.0122E' }),
    }),
    ...jpegSegment({ marker: 0xfe, data: ascii({ text: 'secret comment' }) }),
    ...jpegSegment({
      marker: 0xc0,
      data: [
        8,
        ...be16({ value: height }),
        ...be16({ value: width }),
        1,
        1,
        0x11,
        0,
      ],
    }),
    ...jpegSegment({ marker: 0xda, data: [1, 1, 0, 0, 0x3f, 0] }),
    0x12,
    0x34,
    0xff,
    0xd9,
  ])
}

describe('screenshots in bug reports', () => {
  it('Should read the type and size from the bytes, not the file name', () => {
    expect(
      inspectScreenshot({ bytes: png({ width: 1280, height: 800 }) }),
    ).toEqual({
      type: ScreenshotType.ImagePng,
      width: 1280,
      height: 800,
    })
    expect(
      inspectScreenshot({ bytes: jpeg({ width: 390, height: 844 }) }),
    ).toEqual({
      type: ScreenshotType.ImageJpeg,
      width: 390,
      height: 844,
    })
  })

  it.each([
    [
      'an HTML page named .png',
      Uint8Array.from(ascii({ text: '<script>alert(1)</script>' })),
    ],
    [
      'a GIF',
      Uint8Array.from(ascii({ text: 'GIF89a\u0001\u0000\u0001\u0000' })),
    ],
    [
      'an SVG with a script',
      Uint8Array.from(ascii({ text: '<svg onload="alert(1)"/>' })),
    ],
  ])('Should refuse %s', (_name, bytes) => {
    expect(screenshotProblem({ bytes })).toEqual({
      problem: ScreenshotProblem.Type,
    })
  })

  it('Should refuse an image bomb and an empty or too big file', () => {
    expect(
      screenshotProblem({ bytes: png({ width: 9000, height: 100 }) }),
    ).toEqual({ problem: ScreenshotProblem.Dimensions })
    expect(
      screenshotProblem({ bytes: png({ width: 7000, height: 7000 }) }),
    ).toEqual({
      problem: ScreenshotProblem.Dimensions,
    })
    expect(screenshotProblem({ bytes: new Uint8Array() })).toEqual({
      problem: ScreenshotProblem.Size,
    })
    expect(
      screenshotProblem({ bytes: new Uint8Array(1024 * 1024 + 1) }),
    ).toEqual({
      problem: ScreenshotProblem.Size,
    })
  })

  it('Should remove the location and comments from a JPEG', () => {
    const original = jpeg({ width: 390, height: 844 })
    const stripped = stripScreenshotMetadata({
      bytes: original,
      type: ScreenshotType.ImageJpeg,
    })
    const text = String.fromCharCode(...stripped)

    expect(text).not.toContain('GPS')
    expect(text).not.toContain('secret comment')
    expect(text).toContain('JFIF')
    // Dane obrazu (po SOS) zostają co do bajtu.
    expect([...stripped.subarray(-4)]).toEqual([0x12, 0x34, 0xff, 0xd9])
    expect(inspectScreenshot({ bytes: stripped })).toEqual(
      inspectScreenshot({ bytes: original }),
    )
  })

  it('Should remove text and EXIF chunks from a PNG', () => {
    const original = png({
      width: 100,
      height: 50,
      extra: [
        ...pngChunk({
          name: 'tEXt',
          data: ascii({ text: 'Author\0Jan Kowalski' }),
        }),
        ...pngChunk({ name: 'eXIf', data: ascii({ text: 'GPS' }) }),
      ],
    })
    const stripped = stripScreenshotMetadata({
      bytes: original,
      type: ScreenshotType.ImagePng,
    })
    const text = String.fromCharCode(...stripped)

    expect(text).not.toContain('Kowalski')
    expect(text).not.toContain('eXIf')
    expect(text).toContain('IDAT')
    expect(text).toContain('IEND')
    expect(inspectScreenshot({ bytes: stripped })).toEqual(
      inspectScreenshot({ bytes: original }),
    )
  })

  it('Should fit a big screenshot within 1600 px and keep a small one', () => {
    expect(fittedSize({ width: 3200, height: 2000 })).toEqual({
      width: 1600,
      height: 1000,
    })
    expect(fittedSize({ width: 800, height: 600 })).toEqual({
      width: 800,
      height: 600,
    })
  })
})
