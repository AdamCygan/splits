import { describe, expect, it } from 'vitest'
import {
  fittedSize,
  inspectScreenshot,
  screenshotProblem,
  stripScreenshotMetadata,
} from '../../src/features/feedback/domain/screenshot'

const ascii = (text: string) => [...text].map((char) => char.charCodeAt(0))
const be32 = (value: number) => [
  (value >>> 24) & 0xff,
  (value >>> 16) & 0xff,
  (value >>> 8) & 0xff,
  value & 0xff,
]
const be16 = (value: number) => [(value >>> 8) & 0xff, value & 0xff]

/** Fragment PNG: długość, nazwa, dane i (nieliczone tu) CRC. */
const pngChunk = (name: string, data: Array<number>) => [
  ...be32(data.length),
  ...ascii(name),
  ...data,
  0,
  0,
  0,
  0,
]
const png = (width: number, height: number, extra: Array<number> = []) =>
  Uint8Array.from([
    0x89,
    0x50,
    0x4e,
    0x47,
    0x0d,
    0x0a,
    0x1a,
    0x0a,
    ...pngChunk('IHDR', [...be32(width), ...be32(height), 8, 6, 0, 0, 0]),
    ...extra,
    ...pngChunk('IDAT', [1, 2, 3]),
    ...pngChunk('IEND', []),
  ])

const jpegSegment = (marker: number, data: Array<number>) => [
  0xff,
  marker,
  ...be16(data.length + 2),
  ...data,
]
const jpeg = (width: number, height: number) =>
  Uint8Array.from([
    0xff,
    0xd8,
    ...jpegSegment(0xe0, ascii('JFIF\0')),
    ...jpegSegment(0xe1, ascii('Exif\0\0GPS 52.2297N 21.0122E')),
    ...jpegSegment(0xfe, ascii('secret comment')),
    ...jpegSegment(0xc0, [8, ...be16(height), ...be16(width), 1, 1, 0x11, 0]),
    ...jpegSegment(0xda, [1, 1, 0, 0, 0x3f, 0]),
    0x12,
    0x34,
    0xff,
    0xd9,
  ])

describe('screenshots in bug reports', () => {
  it('Should read the type and size from the bytes, not the file name', () => {
    expect(inspectScreenshot(png(1280, 800))).toEqual({
      type: 'image/png',
      width: 1280,
      height: 800,
    })
    expect(inspectScreenshot(jpeg(390, 844))).toEqual({
      type: 'image/jpeg',
      width: 390,
      height: 844,
    })
  })

  it.each([
    [
      'an HTML page named .png',
      Uint8Array.from(ascii('<script>alert(1)</script>')),
    ],
    ['a GIF', Uint8Array.from(ascii('GIF89a\u0001\u0000\u0001\u0000'))],
    [
      'an SVG with a script',
      Uint8Array.from(ascii('<svg onload="alert(1)"/>')),
    ],
  ])('Should refuse %s', (_name, bytes) => {
    expect(screenshotProblem(bytes)).toEqual({ problem: 'type' })
  })

  it('Should refuse an image bomb and an empty or too big file', () => {
    expect(screenshotProblem(png(9000, 100))).toEqual({ problem: 'dimensions' })
    expect(screenshotProblem(png(7000, 7000))).toEqual({
      problem: 'dimensions',
    })
    expect(screenshotProblem(new Uint8Array())).toEqual({ problem: 'size' })
    expect(screenshotProblem(new Uint8Array(1024 * 1024 + 1))).toEqual({
      problem: 'size',
    })
  })

  it('Should remove the location and comments from a JPEG', () => {
    const original = jpeg(390, 844)
    const stripped = stripScreenshotMetadata(original, 'image/jpeg')
    const text = String.fromCharCode(...stripped)

    expect(text).not.toContain('GPS')
    expect(text).not.toContain('secret comment')
    expect(text).toContain('JFIF')
    // Dane obrazu (po SOS) zostają co do bajtu.
    expect([...stripped.subarray(-4)]).toEqual([0x12, 0x34, 0xff, 0xd9])
    expect(inspectScreenshot(stripped)).toEqual(inspectScreenshot(original))
  })

  it('Should remove text and EXIF chunks from a PNG', () => {
    const original = png(100, 50, [
      ...pngChunk('tEXt', ascii('Author\0Jan Kowalski')),
      ...pngChunk('eXIf', ascii('GPS')),
    ])
    const stripped = stripScreenshotMetadata(original, 'image/png')
    const text = String.fromCharCode(...stripped)

    expect(text).not.toContain('Kowalski')
    expect(text).not.toContain('eXIf')
    expect(text).toContain('IDAT')
    expect(text).toContain('IEND')
    expect(inspectScreenshot(stripped)).toEqual(inspectScreenshot(original))
  })

  it('Should fit a big screenshot within 1600 px and keep a small one', () => {
    expect(fittedSize(3200, 2000)).toEqual({ width: 1600, height: 1000 })
    expect(fittedSize(800, 600)).toEqual({ width: 800, height: 600 })
  })
})
