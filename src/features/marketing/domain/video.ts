import type { Locale } from '#/i18n/config'

export interface PromoVideoFilesProps {
  locale: Locale
}

/**
 * Pliki filmu promocyjnego per język. Generuje je marketing/video/render.py (out/promo-{lang}-*),
 * kopie dla strony leżą w public/media jako timeblame-{lang}-*. Nowa nazwa pliku przy każdej
 * zmianie filmu: /media ma cache na 30 dni. Teksty (tytuł, opis, transkrypcja) są w słowniku marketing.
 */
export function promoVideoFiles(props: PromoVideoFilesProps) {
  const { locale } = props

  const base = `/media/timeblame-${locale}`

  const src = `${base}-voice.mp4`
  const captions = `${base}-voice.vtt`

  return {
    /** Wersja z lektorem (voiceover.py → out/promo-{lang}-web-voice.mp4). */
    src,
    /** Napisy z tekstu lektora (voiceover.py → promo-{lang}.vtt). */
    captions,
    poster: {
      avif: `${base}-poster-1280.avif`,
      avifMedium: `${base}-poster-800.avif`,
      avifSmall: `${base}-poster-640.avif`,
      webp: `${base}-poster-1280.webp`,
      webpMedium: `${base}-poster-800.webp`,
      webpSmall: `${base}-poster-640.webp`,
      width: 1280,
      height: 720,
    },
  }
}

export const promoVideoMeta = {
  /** Polski lektor mówi dłużej, więc sceny PL są rozciągnięte za nim (render.py + timing.json). */
  durationIso: { en: 'PT28S', pl: 'PT30S' },
  uploadDate: '2026-12-03',
  /** true, gdy w public/media leży wersja z lektorem — wtedy film startuje z dźwiękiem. */
  hasVoice: true,
} as const
