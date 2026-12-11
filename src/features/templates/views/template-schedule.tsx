import type { scheduleErrors, ScheduleDraft } from '../domain/schedule-draft'
import { CheckboxGroup, Switch } from '#/components/ui/controls'
import { TimeInput } from '#/components/ui/time-input'
import { useI18n, useMessages } from '#/i18n/context'
import { fmt, weekdayNames, WeekdayStyle } from '#/i18n/format'
import { settingsMessages } from '#/i18n/messages/settings'
import { cn } from '#/lib/utils'
import { useId } from 'react'
import { ScheduleMode } from '#/features/templates/domain/schedule-draft'

export interface ScheduleFieldsProps {
  value: ScheduleDraft
  onChange: (next: ScheduleDraft) => void
  weekStartsOn: number
  errors: ReturnType<typeof scheduleErrors> | null
  durationMissing: string | null
}

/**
 * Powtarzanie szablonu (np. daily w poniedziałki o 10:00, w pozostałe dni o 9:30):
 * dni tygodnia od początku tygodnia z ustawień, ta sama godzina albo inna na każdy dzień.
 */
export function ScheduleFields(props: ScheduleFieldsProps) {
  const { value, onChange, weekStartsOn, errors, durationMissing } = props

  const messages = useMessages({ dictionary: settingsMessages }).templates
    .schedule
  const { locale } = useI18n()
  const id = useId()
  const short = weekdayNames({ locale, style: WeekdayStyle.Short })
  const long = weekdayNames({ locale, style: WeekdayStyle.Long })
  const order = Array.from(
    { length: 7 },
    (_unused, index) => (weekStartsOn + index) % 7,
  )
  const selected = order.filter((day) => value.days.includes(day))

  const isSame = value.mode === ScheduleMode.Same

  const sameView = isSame ? (
    <TimeField
      id={`${id}-time`}
      label={messages.time}
      value={value.time}
      error={errors?.time ?? null}
      onChange={(time) => onChange({ ...value, time })}
    />
  ) : (
    <ul className="grid gap-2.5">
      {selected.map((day) => (
        <li key={day}>
          <TimeField
            id={`${id}-time-${day}`}
            label={long[day]!}
            ariaLabel={fmt({
              template: messages.dayTime,
              variables: { day: long[day]! },
            })}
            value={value.times[day] ?? value.time}
            error={errors?.dayTimes[day] ?? null}
            onChange={(time) =>
              onChange({
                ...value,
                times: { ...value.times, [day]: time },
              })
            }
          />
        </li>
      ))}
    </ul>
  )

  return (
    <fieldset className="space-y-4 rounded-xl border border-line px-4 py-4">
      <legend className="px-1 text-sm font-medium">{messages.legend}</legend>
      <Switch
        label={messages.enable}
        description={messages.hint}
        checked={value.enabled}
        onCheckedChange={(enabled) => onChange({ ...value, enabled })}
      />
      {value.enabled && (
        <>
          {durationMissing && (
            <p role="alert" className="text-sm font-medium text-destructive">
              {durationMissing}
            </p>
          )}
          <CheckboxGroup
            legend={messages.days}
            error={errors?.days}
            value={value.days}
            onChange={(days) => onChange({ ...value, days })}
            options={order.map((day) => ({ value: day, label: short[day]! }))}
          />
          <div role="radiogroup" aria-labelledby={`${id}-mode`}>
            <p id={`${id}-mode`} className="sr-only">
              {messages.legend}
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {[ScheduleMode.Same, ScheduleMode.Each].map((mode) => {
                const isChosenMode = value.mode === mode

                const modeClasses = isChosenMode
                  ? 'border-ink bg-surface shadow-sm'
                  : 'border-line hover:border-ink/40'
                const isSameMode = mode === ScheduleMode.Same

                const modeLabel = isSameMode ? messages.same : messages.each

                return (
                  <label
                    key={mode}
                    className={cn(
                      'flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors',
                      'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring',
                      modeClasses,
                    )}
                  >
                    <input
                      type="radio"
                      name={`${id}-mode`}
                      checked={value.mode === mode}
                      onChange={() => {
                        const isEach = mode === ScheduleMode.Each

                        const times = isEach
                          ? Object.fromEntries(
                              value.days.map((day) => [
                                day,
                                value.times[day] ?? value.time,
                              ]),
                            )
                          : value.times

                        return onChange({
                          ...value,
                          mode,
                          // Przy przejściu na osobne godziny każdy dzień startuje od wspólnej.
                          times,
                        })
                      }}
                      className="size-4 accent-ink"
                    />
                    {modeLabel}
                  </label>
                )
              })}
            </div>
          </div>
          {sameView}
        </>
      )}
    </fieldset>
  )
}

interface TimeFieldProps {
  id: string
  label: string
  ariaLabel?: string
  value: string
  error: string | null
  onChange: (value: string) => void
}

function TimeField(props: TimeFieldProps) {
  const { id, label, ariaLabel, value, error, onChange } = props

  const timeInputAriaInvalid = error ? true : undefined
  const timeInputAriaDescribedby = error ? `${id}-error` : undefined

  return (
    <div className="flex items-center gap-3">
      <label htmlFor={id} className="min-w-24 text-sm font-medium">
        {label}
      </label>
      <TimeInput
        id={id}
        className="w-40 shrink-0"
        value={value}
        aria-label={ariaLabel}
        aria-invalid={timeInputAriaInvalid}
        aria-describedby={timeInputAriaDescribedby}
        onChange={onChange}
      />
      {error && (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
