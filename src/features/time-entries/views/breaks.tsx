import { formatClock } from '../domain/clock'
import { Button } from '#/components/ui/button'
import { Field } from '#/components/ui/controls'
import { Dialog, DialogContent, DialogSize } from '#/components/ui/dialog'
import { Input } from '#/components/ui/input'
import { ProgressBar, ProgressTone } from '#/components/ui/progress-bar'
import { StatTile } from '#/components/ui/stats'
import { TimeInput } from '#/components/ui/time-input'
import {
  useBreakDay,
  useBreakListActions,
  useEndBreak,
  useStartBreak,
} from '#/features/breaks/controllers/use-breaks'
import {
  readBreakDraft,
  BreakFormError,
} from '#/features/breaks/domain/break-form'
import type { WorkBreak } from '#/features/breaks/data/dto'
import { useFormat, useMessages } from '#/i18n/context'
import { fmt } from '#/i18n/format'
import { appMessages } from '#/i18n/messages/app'
import { entriesMessages } from '#/i18n/messages/entries'
import { Coffee, List as ListIcon, Pencil, Play, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'

export interface BreakBarProps {
  running: WorkBreak
}

/**
 * Pasek trwającej przerwy (zamiast paska timera): licznik, ile zostało z dziennego limitu
 * i „Koniec przerwy”, które od razu wznawia zadanie wstrzymane na jej czas.
 */
export function BreakBar(props: BreakBarProps) {
  const { running } = props

  const messages = useMessages({ dictionary: entriesMessages })
  const format = useFormat()
  const day = useBreakDay({ date: running.workDate })
  const end = useEndBreak()
  const left = day.limit - day.used

  useEffect(() => {
    const base = document.title.replace(/^☕ [\d:]+ · /, '')

    document.title = `☕ ${formatClock({ seconds: day.seconds })} · ${base}`

    return () => {
      document.title = document.title.replace(/^☕ [\d:]+ · /, '')
    }
  }, [day.seconds])

  const hasTimeLeft = left >= 0

  const remainingText = hasTimeLeft
    ? fmt({
        template: messages.breaks.left,
        variables: { time: format.minutes(left) },
      })
    : fmt({
        template: messages.breaks.over,
        variables: { time: format.minutes(-left) },
      })
  const resumeEntryIdView = running.resumeEntryId ? (
    <>
      <Play aria-hidden className="size-3.5" fill="currentColor" />
      {messages.breaks.endResume}
    </>
  ) : (
    messages.breaks.end
  )

  const hasLimit = day.limit > 0

  return (
    <section
      aria-label={messages.breaks.running}
      className="sticky top-0 z-20 border-b border-white/10 bg-[var(--ink-fixed)] text-white"
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 sm:px-6 md:px-10">
        <span
          aria-hidden
          className="grid size-8 shrink-0 place-items-center rounded-full bg-[var(--wt-pair)]"
        >
          <Coffee className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">
            {messages.breaks.running}
            {running.startTime &&
              ` · ${fmt({ template: messages.breaks.since, variables: { time: format.time(running.startTime) } })}`}
          </p>
          {hasLimit && (
            <p className="truncate text-xs text-white/75">{remainingText}</p>
          )}
        </div>
        <span
          role="timer"
          aria-label={fmt({
            template: messages.timer.elapsed,
            variables: {
              time: formatClock({ seconds: day.seconds }),
            },
          })}
          className="font-mono text-lg font-semibold tabular-nums sm:text-xl"
        >
          {formatClock({ seconds: day.seconds })}
        </span>
        {/* Telefon: dwa równe przyciski w osobnym wierszu, tekst może się zawinąć, żeby pasek
            nie rozpychał strony w bok; od sm obok licznika. */}
        <div className="grid w-full auto-cols-fr grid-flow-col gap-2 sm:flex sm:w-auto sm:shrink-0">
          {running.resumeEntryId && (
            <Button
              variant="outline"
              disabled={end.isPending}
              onClick={() => end.mutate({ id: running.id, resume: false })}
              className="h-auto min-h-10 border-white/30 bg-transparent px-3 py-1.5 leading-tight whitespace-normal text-white hover:bg-white/10 hover:text-white sm:whitespace-nowrap"
            >
              {messages.breaks.endOnly}
            </Button>
          )}
          <Button
            disabled={end.isPending}
            onClick={() => end.mutate({ id: running.id, resume: true })}
            className="h-auto min-h-10 bg-white px-3 py-1.5 leading-tight whitespace-normal text-[var(--ink-fixed)] hover:bg-white/90 sm:px-4 sm:whitespace-nowrap"
          >
            {resumeEntryIdView}
          </Button>
        </div>
      </div>
    </section>
  )
}

export interface BreakTileProps {
  date: string
}

/** Kafelek „Przerwy” na Dziś: ile wykorzystane z limitu, start przerwy i lista. */
export function BreakTile(props: BreakTileProps) {
  const { date } = props

  const messages = useMessages({ dictionary: entriesMessages }).breaks
  const format = useFormat()
  const day = useBreakDay({ date })
  const [open, setOpen] = useState(false)
  const left = day.limit - day.used
  const hasLimit = day.limit > 0

  const share = hasLimit ? Math.min(100, (day.used / day.limit) * 100) : 0
  const statTileValue = hasLimit
    ? fmt({
        template: messages.tileValue,
        variables: {
          used: format.minutes(day.used),
          limit: format.minutes(day.limit),
        },
      })
    : format.minutes(day.used)
  const isOverLimit = left < 0

  const progressBarTone = isOverLimit ? ProgressTone.Warn : ProgressTone.Pair
  const overLimitView = isOverLimit ? (
    <p className="mt-1.5 text-xs font-medium text-ink">
      {fmt({
        template: messages.tileOver,
        variables: { time: format.minutes(-left) },
      })}
    </p>
  ) : (
    <p className="sr-only">
      {fmt({
        template: messages.tileLeft,
        variables: { time: format.minutes(left) },
      })}
    </p>
  )

  return (
    <StatTile
      label={messages.tile}
      action={
        <Button
          size="icon"
          variant="ghost"
          className="-my-1.5 -mr-2 size-8"
          title={messages.manage}
          aria-label={messages.manage}
          onClick={() => setOpen(true)}
        >
          <ListIcon aria-hidden className="size-4" />
        </Button>
      }
      value={statTileValue}
    >
      {hasLimit && (
        <>
          <ProgressBar value={share} tone={progressBarTone} className="mt-2" />
          {overLimitView}
        </>
      )}
      {open && (
        <BreaksDialog date={date} day={day} onClose={() => setOpen(false)} />
      )}
    </StatTile>
  )
}

export interface StartBreakButtonProps {
  date: string
}

/** „Zacznij przerwę” w pasku nad dniem: tylko dziś i gdy przerwa nie trwa. */
export function StartBreakButton(props: StartBreakButtonProps) {
  const { date } = props

  const messages = useMessages({ dictionary: entriesMessages }).breaks
  const day = useBreakDay({ date })
  const start = useStartBreak()
  if (day.running) {
    return null
  }

  return (
    <Button
      variant="outline"
      disabled={start.isPending}
      onClick={() => start.mutate()}
    >
      <Coffee aria-hidden />
      {messages.startLabel}
    </Button>
  )
}

interface BreaksDialogProps {
  date: string
  day: ReturnType<typeof useBreakDay>
  onClose: () => void
}

interface StartEditingProps {
  workBreak: WorkBreak
}

interface LabelProps {
  workBreak: WorkBreak
}

/** Lista przerw z dnia z poprawką, usuwaniem i dopisaniem zapomnianej przerwy. */
function BreaksDialog(props: BreaksDialogProps) {
  const { date, day, onClose } = props

  const messages = useMessages({ dictionary: entriesMessages }).breaks
  const app = useMessages({ dictionary: appMessages })
  const format = useFormat()
  const [duration, setDuration] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [submitted, setSubmitted] = useState(false)
  /** Przerwa poprawiana w formularzu; null = formularz dopisuje nową. */
  const [editing, setEditing] = useState<WorkBreak | null>(null)

  const draft = readBreakDraft({ duration, from, to })
  const { hasTimes, minutes } = draft
  const isTimes = draft.error === BreakFormError.Times
  const isDuration = draft.error === BreakFormError.Duration

  const error = isTimes
    ? messages.timesError
    : isDuration
      ? messages.durationError
      : null

  const resetForm = () => {
    setDuration('')
    setFrom('')
    setTo('')
    setSubmitted(false)
    setEditing(null)
  }

  const { add, update, remove } = useBreakListActions({ onAdded: resetForm })

  const startEditing = (props: StartEditingProps) => {
    const { workBreak } = props

    setEditing(workBreak)
    setSubmitted(false)
    setFrom(workBreak.startTime ?? '')
    setTo(workBreak.endTime ?? '')
    setDuration(String(workBreak.durationMinutes))
  }

  const label = (props: LabelProps) => {
    const { workBreak } = props

    const workBreakEndTime = workBreak.endTime
    const workBreakStartTime = workBreak.startTime
    const hasStartTimeAndHasEndTime = workBreakStartTime && workBreakEndTime
    const hasRunningAndHasStartTime = workBreak.running && workBreakStartTime

    const now = messages.now
    const breakLabel = hasStartTimeAndHasEndTime
      ? format.timeRange(workBreakStartTime, workBreakEndTime)
      : hasRunningAndHasStartTime
        ? `${format.time(workBreakStartTime)}–${now}`
        : null

    return breakLabel
  }

  const submit = (formEvent: FormEvent) => {
    formEvent.preventDefault()
    setSubmitted(true)

    if (error) {
      return
    }

    const startTime = hasTimes ? from : null
    const endTime = hasTimes ? to : null

    const input = {
      workDate: date,
      startTime,
      endTime,
      durationMinutes: minutes ?? 1,
    }
    if (editing) {
      update.mutate({ id: editing.id, input })
    } else {
      add.mutate(input)
    }
  }

  const isSaving = add.isPending || update.isPending

  const hasLimit = day.limit > 0

  const dialogContentDescription = hasLimit
    ? fmt({
        template: messages.dialogLead,
        variables: { limit: format.minutes(day.limit) },
      })
    : messages.dialogLeadNoLimit
  const noList = day.list.length === 0

  const listView = noList ? (
    <p className="text-ink-soft">{messages.empty}</p>
  ) : (
    <ul className="divide-y divide-line rounded-xl border border-line">
      {day.list.map((workBreak) => {
        const runningText = workBreak.running
          ? '…'
          : format.minutes(workBreak.durationMinutes)

        return (
          <li
            key={workBreak.id}
            className="flex items-center gap-3 px-3.5 py-2.5"
          >
            <Coffee aria-hidden className="size-4 shrink-0 text-ink-soft" />
            <span className="flex-1 text-sm tabular-nums">
              {label({ workBreak })}
            </span>
            <span className="text-sm font-semibold tabular-nums">
              {runningText}
            </span>
            {!workBreak.running && (
              <Button
                variant="ghost"
                size="icon"
                aria-pressed={editing?.id === workBreak.id}
                aria-label={fmt({
                  template: messages.editLabel,
                  variables: {
                    time:
                      label({ workBreak }) ??
                      format.minutes(workBreak.durationMinutes),
                  },
                })}
                onClick={() => startEditing({ workBreak })}
              >
                <Pencil aria-hidden className="size-4" />
              </Button>
            )}
            {!workBreak.running && (
              <Button
                variant="ghost"
                size="icon"
                disabled={remove.isPending}
                aria-label={fmt({
                  template: messages.removeLabel,
                  variables: {
                    time:
                      label({ workBreak }) ??
                      format.minutes(workBreak.durationMinutes),
                  },
                })}
                onClick={() => remove.mutate(workBreak.id)}
              >
                <Trash2 aria-hidden className="size-4" />
              </Button>
            )}
          </li>
        )
      })}
    </ul>
  )
  const addLabel = editing ? messages.editTitle : messages.add
  const shownAddLead = editing ? messages.editLead : messages.addLead
  const showsNotHasTimes = submitted && !hasTimes

  const fieldError = showsNotHasTimes ? error : null
  const showsTimes = submitted && hasTimes

  const durationError = showsTimes ? error : null
  const submitLabel = editing ? messages.save : messages.add

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        size={DialogSize.Sm}
        title={messages.dialogTitle}
        description={dialogContentDescription}
        closeLabel={app.actions.close}
      >
        {listView}

        <form
          noValidate
          onSubmit={submit}
          className="mt-6 space-y-4 border-t border-line pt-5"
        >
          <div>
            <h3 className="font-semibold">{addLabel}</h3>
            <p className="text-sm text-ink-soft">{shownAddLead}</p>
          </div>
          <Field label={messages.duration} error={fieldError}>
            {(fieldProps) => {
              const hasTimesAndHasMinutes = hasTimes && minutes

              const inputValue = hasTimesAndHasMinutes
                ? String(minutes)
                : duration

              return (
                <div className="space-y-2">
                  <Input
                    {...fieldProps}
                    autoComplete="off"
                    disabled={hasTimes}
                    value={inputValue}
                    onChange={(event) => setDuration(event.target.value)}
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {[5, 10, 15, 30].map((presetMinutes) => {
                      const isPresetChosen =
                        !hasTimes && minutes === presetMinutes

                      const buttonVariant = isPresetChosen
                        ? 'default'
                        : 'outline'

                      return (
                        <Button
                          key={presetMinutes}
                          type="button"
                          size="sm"
                          variant={buttonVariant}
                          aria-pressed={isPresetChosen}
                          disabled={hasTimes}
                          onClick={() => setDuration(String(presetMinutes))}
                        >
                          {format.minutes(presetMinutes)}
                        </Button>
                      )
                    })}
                  </div>
                </div>
              )
            }}
          </Field>
          <fieldset>
            <legend className="text-sm text-ink-soft">
              {messages.timesHint}
            </legend>
            <div className="mt-2 grid grid-cols-2 gap-3">
              <Field label={messages.from}>
                {(fieldProps) => (
                  <TimeInput {...fieldProps} value={from} onChange={setFrom} />
                )}
              </Field>
              <Field label={messages.to} error={durationError}>
                {(fieldProps) => (
                  <TimeInput {...fieldProps} value={to} onChange={setTo} />
                )}
              </Field>
            </div>
          </fieldset>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={isSaving} aria-busy={isSaving}>
              {submitLabel}
            </Button>
            {editing && (
              <Button type="button" variant="outline" onClick={resetForm}>
                {messages.cancelEdit}
              </Button>
            )}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
