export interface ScreenshotRejection {
  problem: ScreenshotProblem
}

export interface ScreenshotAccepted {
  info: ScreenshotInfo
}

export interface PixelSize {
  width: number
  height: number
}

export enum ScreenshotType {
  ImagePng = 'image/png',
  ImageJpeg = 'image/jpeg',
}

/**
 * Zrzuty ekranu w zgłoszeniach. Serwer nie wierzy nagłówkowi Content-Type ani nazwie pliku:
 * typ rozpoznaje po pierwszych bajtach (magic bytes), wymiary czyta z nagłówka obrazu, a przed
 * zapisem usuwa metadane (EXIF z położeniem GPS, opisy, daty), które zdjęcie mogłoby nieść.
 * Wszystko tu jest czyste: same bajty na wejściu i na wyjściu, bez dekodowania pikseli.
 */

export const SCREENSHOT_TYPES = Object.values(ScreenshotType)

export const SCREENSHOT_LIMITS = {
  /** Na zgłoszenie. */
  perReport: 3,
  /** Po kompresji w przeglądarce zrzut ma zwykle 100–400 kB. */
  maxBytes: 1024 * 1024,
  /** Wymiary chronią przed „bombą dekompresyjną”: mały plik, gigantyczny obraz. */
  maxSide: 8000,
  maxPixels: 40_000_000,
  /** Zrzuty dołącza się zaraz po wysłaniu zgłoszenia, nie dowolnie później. */
  attachWithinMinutes: 30,
} as const

export interface ScreenshotInfo {
  type: ScreenshotType
  width: number
  height: number
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

interface StartsWithProps {
  bytes: Uint8Array
  prefix: ReadonlyArray<number>
}

const startsWith = (props: StartsWithProps) => {
  const { bytes, prefix } = props

  return prefix.every((byte, index) => bytes[index] === byte)
}

interface Uint16Props {
  bytes: Uint8Array
  at: number
}

const uint16 = (props: Uint16Props) => {
  const { bytes, at } = props

  return ((bytes[at] ?? 0) << 8) | (bytes[at + 1] ?? 0)
}

interface Uint32Props {
  bytes: Uint8Array
  at: number
}

const uint32 = (props: Uint32Props) => {
  const { bytes, at } = props

  return (
    (((bytes[at] ?? 0) << 24) >>> 0) +
    ((bytes[at + 1] ?? 0) << 16) +
    ((bytes[at + 2] ?? 0) << 8) +
    (bytes[at + 3] ?? 0)
  )
}

interface ChunkNameProps {
  bytes: Uint8Array
  at: number
}

const chunkName = (props: ChunkNameProps) => {
  const { bytes, at } = props

  return String.fromCharCode(...bytes.subarray(at, at + 4))
}

interface ConcatProps {
  parts: ReadonlyArray<Uint8Array>
}

function concat(props: ConcatProps) {
  const { parts } = props

  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let offset = 0

  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }

  return out
}

interface IsStartOfFrameProps {
  marker: number
}

/** Znaczniki SOF z wymiarami (bez DHT C4, JPG C8 i DAC CC, które dzielą ten zakres). */
const isStartOfFrame = (props: IsStartOfFrameProps) => {
  const { marker } = props

  return (
    marker >= 0xc0 &&
    marker <= 0xcf &&
    marker !== 0xc4 &&
    marker !== 0xc8 &&
    marker !== 0xcc
  )
}

interface HasNoLengthProps {
  marker: number
}

/** Segmenty JPEG bez długości: SOI, EOI, RST0–7 i TEM. */
const hasNoLength = (props: HasNoLengthProps) => {
  const { marker } = props

  return (
    marker === 0xd8 ||
    marker === 0xd9 ||
    marker === 0x01 ||
    (marker >= 0xd0 && marker <= 0xd7)
  )
}

interface JpegSegment {
  marker: number
  start: number
  end: number
}

interface JpegSegmentsProps {
  bytes: Uint8Array
}

/** Segmenty nagłówka JPEG aż do początku danych obrazu (SOS); null = plik uszkodzony. */
function jpegSegments(props: JpegSegmentsProps) {
  const { bytes } = props

  const segments: Array<JpegSegment> = []
  let at = 2

  while (at + 4 <= bytes.length) {
    const isMarker = bytes[at] === 0xff
    if (!isMarker) {
      return null
    }

    const marker = bytes[at + 1]!
    const isStandalone = hasNoLength({ marker })
    if (isStandalone) {
      at += 2
      continue
    }

    const end = at + 2 + uint16({ bytes, at: at + 2 })
    const isTruncated = end > bytes.length
    if (isTruncated) {
      return null
    }

    segments.push({ marker, start: at, end })
    const isScanStart = marker === 0xda
    if (isScanStart) {
      return { segments, imageDataAt: end }
    }

    at = end
  }

  return null
}

interface InspectJpegProps {
  bytes: Uint8Array
}

function inspectJpeg(props: InspectJpegProps): ScreenshotInfo | null {
  const { bytes } = props

  const parsed = jpegSegments({ bytes })
  if (!parsed) {
    return null
  }

  const frame = parsed.segments.find((segment) =>
    isStartOfFrame({ marker: segment.marker }),
  )
  if (!frame) {
    return null
  }

  const height = uint16({ bytes, at: frame.start + 5 })
  const width = uint16({ bytes, at: frame.start + 7 })

  return {
    type: ScreenshotType.ImageJpeg,
    height,
    width,
  }
}

interface InspectPngProps {
  bytes: Uint8Array
}

function inspectPng(props: InspectPngProps): ScreenshotInfo | null {
  const { bytes } = props

  const isHeaderFirst = chunkName({ bytes, at: 12 }) === 'IHDR'
  if (!isHeaderFirst) {
    return null
  }

  const width = uint32({ bytes, at: 16 })
  const height = uint32({ bytes, at: 20 })

  return {
    type: ScreenshotType.ImagePng,
    width,
    height,
  }
}

export interface InspectScreenshotProps {
  bytes: Uint8Array
}

/** Typ i wymiary obrazu z jego bajtów; null = to nie jest PNG ani JPEG (bez względu na nazwę). */
export function inspectScreenshot(
  props: InspectScreenshotProps,
): ScreenshotInfo | null {
  const { bytes } = props

  const isPng = startsWith({ bytes, prefix: PNG_SIGNATURE })
  if (isPng) {
    return inspectPng({ bytes })
  }

  const isJpeg = startsWith({ bytes, prefix: [0xff, 0xd8, 0xff] })
  if (isJpeg) {
    return inspectJpeg({ bytes })
  }

  return null
}

export enum ScreenshotProblem {
  Type = 'type',
  Size = 'size',
  Dimensions = 'dimensions',
}

export interface ScreenshotProblemProps {
  bytes: Uint8Array
}

/** Czy plik nadaje się na zrzut: typ z bajtów, rozmiar i wymiary w limitach. */
export function screenshotProblem(
  props: ScreenshotProblemProps,
): ScreenshotRejection | ScreenshotAccepted {
  const { bytes } = props

  const isWrongSize =
    bytes.length === 0 || bytes.length > SCREENSHOT_LIMITS.maxBytes
  if (isWrongSize) {
    return { problem: ScreenshotProblem.Size }
  }

  const info = inspectScreenshot({ bytes })
  if (!info) {
    return { problem: ScreenshotProblem.Type }
  }

  const { width, height } = info
  const isWrongDimensions =
    width < 1 ||
    height < 1 ||
    width > SCREENSHOT_LIMITS.maxSide ||
    height > SCREENSHOT_LIMITS.maxSide ||
    width * height > SCREENSHOT_LIMITS.maxPixels
  if (isWrongDimensions) {
    return { problem: ScreenshotProblem.Dimensions }
  }

  return { info }
}

/** JPEG: zostają JFIF (APP0), profil kolorów (APP2), Adobe (APP14) i dane obrazu. */
const KEPT_JPEG_APPS = new Set([0xe0, 0xe2, 0xee])

interface StripJpegProps {
  bytes: Uint8Array
}

function stripJpeg(props: StripJpegProps) {
  const { bytes } = props

  const parsed = jpegSegments({ bytes })
  if (!parsed) {
    return bytes
  }

  const kept = parsed.segments.filter((segment) => {
    const isApp = segment.marker >= 0xe0 && segment.marker <= 0xef
    const isComment = segment.marker === 0xfe
    if (isComment) {
      return false
    }

    const notIsAppOrIsMarkerInKEPTJPEGAPPS =
      !isApp || KEPT_JPEG_APPS.has(segment.marker)

    return notIsAppOrIsMarkerInKEPTJPEGAPPS
  })

  return concat({
    parts: [
      bytes.subarray(0, 2),
      ...kept.map((segment) => bytes.subarray(segment.start, segment.end)),
      bytes.subarray(parsed.imageDataAt),
    ],
  })
}

/** PNG: bez tekstów (tEXt, zTXt, iTXt), EXIF-u i daty modyfikacji. */
const DROPPED_PNG_CHUNKS = new Set(['tEXt', 'zTXt', 'iTXt', 'eXIf', 'tIME'])

interface StripPngProps {
  bytes: Uint8Array
}

function stripPng(props: StripPngProps) {
  const { bytes } = props

  const parts: Array<Uint8Array> = [bytes.subarray(0, 8)]
  let at = 8

  while (at + 12 <= bytes.length) {
    const end = at + 12 + uint32({ bytes, at })
    const isTruncated = end > bytes.length
    if (isTruncated) {
      return bytes
    }

    const name = chunkName({ bytes, at: at + 4 })
    const isDropped = DROPPED_PNG_CHUNKS.has(name)
    if (!isDropped) {
      parts.push(bytes.subarray(at, end))
    }

    const isLast = name === 'IEND'
    if (isLast) {
      break
    }

    at = end
  }

  return concat({ parts })
}

export interface StripScreenshotMetadataProps {
  bytes: Uint8Array
  type: ScreenshotType
}

/** Zrzut bez metadanych (położenie, aparat, opisy); piksele zostają bez zmian. */
export function stripScreenshotMetadata(props: StripScreenshotMetadataProps) {
  const { bytes, type } = props

  const isImagePng = type === ScreenshotType.ImagePng

  const stripped = isImagePng ? stripPng({ bytes }) : stripJpeg({ bytes })

  return stripped
}

export interface FittedSizeProps {
  width: number
  height: number
  maxSide?: number
}

/** Wymiary zrzutu po zmniejszeniu w przeglądarce: dłuższy bok najwyżej `maxSide`. */
export function fittedSize(props: FittedSizeProps): PixelSize {
  const { width, height, maxSide = 1600 } = props

  const scale = Math.min(1, maxSide / Math.max(width, height))

  const widthValue = Math.max(1, Math.round(width * scale))
  const heightValue = Math.max(1, Math.round(height * scale))

  return {
    width: widthValue,
    height: heightValue,
  }
}
