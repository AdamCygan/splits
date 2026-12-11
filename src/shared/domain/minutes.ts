export interface ToMinutesProps {
  time: string
}

/** Godzina 'HH:MM' → minuty od północy. */
export const toMinutes = (props: ToMinutesProps) => {
  const { time } = props

  const [hours, minutes] = time.split(':').map(Number)

  return hours! * 60 + minutes!
}

export interface FromMinutesProps {
  minutes: number
}

/** Minuty od północy → 'HH:MM'; wartości spoza doby zawijają się (−5 → 23:55, 1445 → 00:05). */
export const fromMinutes = (props: FromMinutesProps) => {
  const { minutes } = props

  const minutesOfDay = ((Math.round(minutes) % 1440) + 1440) % 1440

  return `${String(Math.floor(minutesOfDay / 60)).padStart(2, '0')}:${String(minutesOfDay % 60).padStart(2, '0')}`
}
