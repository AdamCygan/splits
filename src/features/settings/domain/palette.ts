import { PALETTE } from '#/features/task-types/domain/rules'
import { useMessages } from '#/i18n/context'
import { settingsMessages } from '#/i18n/messages/settings'

/** Kolory palety z nazwami w języku użytkownika (dla ColorPicker i czytników ekranu). */
export function usePalette() {
  const names = useMessages({ dictionary: settingsMessages }).colors

  return PALETTE.map((swatch) => ({
    value: swatch.value,
    label: names[swatch.name],
  }))
}

export interface WithCurrentProps {
  swatches: ReturnType<typeof usePalette>
  current: string
}

/** Jeśli zapisany kolor spoza palety — dokładamy go, żeby nie zniknął z wyboru. */
export function withCurrent(props: WithCurrentProps) {
  const { swatches, current } = props

  const hasAnySwatch = swatches.some(
    (swatch) => swatch.value.toLowerCase() === current.toLowerCase(),
  )

  const swatchesWithCurrent = hasAnySwatch
    ? swatches
    : [...swatches, { value: current, label: current }]

  return swatchesWithCurrent
}
