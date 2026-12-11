export interface FormatClockProps {
  seconds: number
}

export const formatClock = (props: FormatClockProps) => {
  const { seconds } = props

  return [
    Math.floor(seconds / 3600),
    Math.floor(seconds / 60) % 60,
    seconds % 60,
  ]
    .map((count, index) => {
      const noIndex = index === 0

      const part = noIndex ? String(count) : String(count).padStart(2, '0')

      return part
    })
    .join(':')
}
