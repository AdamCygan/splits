import { SCREENSHOT_LIMITS, fittedSize } from '../domain/screenshot'

export interface CompressedScreenshot {
  image: Blob
  width: number
  height: number
}

const toBlob = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', quality),
  )

/**
 * Zrzut w przeglądarce: zmniejszony do 1600 px i zapisany na nowo jako JPEG. Nowy plik nie ma
 * metadanych (np. położenia z telefonu) i mieści się w 1 MB. Null = to nie jest obraz.
 */
export async function compressScreenshot(
  file: Blob,
): Promise<CompressedScreenshot | null> {
  const bitmap = await createImageBitmap(file).catch(() => null)
  if (!bitmap) {
    return null
  }

  const { width, height } = fittedSize(bitmap.width, bitmap.height)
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
    const image = await toBlob(canvas, quality)
    const fits = image !== null && image.size <= SCREENSHOT_LIMITS.maxBytes
    if (fits) {
      return { image, width, height }
    }
  }

  return null
}
