import { SCREENSHOT_LIMITS, fittedSize } from '../domain/screenshot'

export interface CompressedScreenshot {
  image: Blob
  width: number
  height: number
}

interface ToBlobProps {
  canvas: HTMLCanvasElement
  quality: number
}

const toBlob = (props: ToBlobProps) => {
  const { canvas, quality } = props

  return new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', quality),
  )
}

export interface CompressScreenshotProps {
  file: Blob
}

/**
 * Zrzut w przeglądarce: zmniejszony do 1600 px i zapisany na nowo jako JPEG. Nowy plik nie ma
 * metadanych (np. położenia z telefonu) i mieści się w 1 MB. Null = to nie jest obraz.
 */
export async function compressScreenshot(
  props: CompressScreenshotProps,
): Promise<CompressedScreenshot | null> {
  const { file } = props

  const bitmap = await createImageBitmap(file).catch(() => null)
  if (!bitmap) {
    return null
  }

  const { width, height } = fittedSize({
    width: bitmap.width,
    height: bitmap.height,
  })
  const canvas = document.createElement('canvas')

  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) {
    return null
  }

  // JPEG nie ma przezroczystości: białe tło zamiast czarnego pod przezroczystym PNG.
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, width, height)
  context.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()

  for (const quality of [0.85, 0.7, 0.55]) {
    const image = await toBlob({ canvas, quality })
    const fits = image !== null && image.size <= SCREENSHOT_LIMITS.maxBytes
    if (fits) {
      return { image, width, height }
    }
  }

  return null
}
