import { cn } from '#/lib/utils'

/** Kolor paska postępu. */
export enum ProgressTone {
  Ink = 'ink',
  Warn = 'warn',
  Pair = 'pair',
}

const TONES: Readonly<Record<ProgressTone, string>> = {
  [ProgressTone.Ink]: 'bg-ink',
  [ProgressTone.Warn]: 'bg-wt-review',
  [ProgressTone.Pair]: 'bg-[var(--wt-pair)]',
}

export interface ProgressBarProps {
  value: number
  tone?: ProgressTone
  className?: string
}

/**
 * Cienki pasek postępu (cel dnia, przerwy). Ozdobny: wartość jest zawsze podana tekstem
 * obok, więc pasek jest ukryty przed czytnikami. Wartość 0–100 (przycinana).
 */
export function ProgressBar(props: ProgressBarProps) {
  const { value, tone = ProgressTone.Ink, className } = props

  return (
    <div
      aria-hidden
      className={cn('h-1.5 overflow-hidden rounded-full bg-muted', className)}
    >
      <div
        className={cn('h-full rounded-full', TONES[tone])}
        style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
      />
    </div>
  )
}
