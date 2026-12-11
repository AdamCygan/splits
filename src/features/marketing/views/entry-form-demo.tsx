import { useState } from 'react'
import type { ComponentType, KeyboardEvent } from 'react'
import { Check } from 'lucide-react'
import {
  workKindColors,
  WorkKind,
} from '#/features/task-types/domain/work-types'
import { useMessages } from '#/i18n/context'
import { commonMessages } from '#/i18n/messages/common'
import { marketingMessages } from '#/i18n/messages/marketing'
import type { MarketingMessages } from '#/i18n/messages/marketing'
import { cn } from '#/lib/utils'

interface FieldKindOf<TKind> {
  kind: TKind
}

/**
 * Formularz, który zmienia się z typem pracy.
 * Odzwierciedla konfigurację typów pracy (link wymagany/opcjonalny, opis, czas).
 * Zakładki obsługują strzałki ← → (wzorzec WAI-ARIA Tabs).
 */

type Copy = MarketingMessages['formDemo']

/** Rodzaje pól w podglądzie formularza (klucz rejestru komponentów pól). */
enum DemoField {
  Text = 'text',
  StoryPoints = 'sp',
  Range = 'range',
  Duration = 'duration',
  Toggles = 'toggles',
}

interface TextSpec {
  kind: DemoField.Text
  label: string
  value: string
  required?: boolean
}

interface StoryPointsSpec {
  kind: DemoField.StoryPoints
  value: number
}

interface RangeSpec {
  kind: DemoField.Range
  from: string
  to: string
}

interface DurationSpec {
  kind: DemoField.Duration
  value: string
}

interface TogglesSpec {
  kind: DemoField.Toggles
}

type FieldSpec =
  TextSpec | StoryPointsSpec | RangeSpec | DurationSpec | TogglesSpec

type FormKind = Exclude<WorkKind, 'meeting'>

interface BuildFormsProps {
  copy: Copy
  tabLabel: (formKind: FormKind) => string
}

function buildForms(props: BuildFormsProps) {
  const { copy, tabLabel } = props

  const fieldLabels = copy.fields
  const values = copy.values

  return (
    [
      [
        WorkKind.Task,
        [
          {
            kind: DemoField.Text,
            label: fieldLabels.title,
            value: values.taskTitle,
            required: true,
          },
          {
            kind: DemoField.Text,
            label: fieldLabels.taskLink,
            value: 'https://jira.example.com/browse/PAY-142',
          },
          { kind: DemoField.StoryPoints, value: 3 },
          { kind: DemoField.Range, from: '09:15', to: '11:25' },
          {
            kind: DemoField.Text,
            label: fieldLabels.description,
            value: values.description,
          },
        ],
      ],
      [
        WorkKind.CodeReview,
        [
          {
            kind: DemoField.Text,
            label: fieldLabels.mrLink,
            value: 'https://gitlab.example.com/shop/-/merge_requests/481',
            required: true,
          },
          { kind: DemoField.Duration, value: '25 min' },
          { kind: DemoField.StoryPoints, value: 0.5 },
        ],
      ],
      [
        WorkKind.PairProgramming,
        [
          {
            kind: DemoField.Text,
            label: fieldLabels.title,
            value: values.pairTitle,
            required: true,
          },
          { kind: DemoField.Duration, value: '1 h' },
          { kind: DemoField.StoryPoints, value: 1 },
        ],
      ],
      [
        WorkKind.AdditionalWork,
        [
          {
            kind: DemoField.Text,
            label: fieldLabels.title,
            value: values.extraTitle,
            required: true,
          },
          { kind: DemoField.Duration, value: '40 min' },
          { kind: DemoField.StoryPoints, value: 0.5 },
        ],
      ],
      [
        WorkKind.Custom,
        [
          {
            kind: DemoField.Text,
            label: fieldLabels.typeName,
            value: values.customTitle,
            required: true,
          },
          { kind: DemoField.Toggles },
        ],
      ],
    ] as Array<[FormKind, Array<FieldSpec>]>
  ).map(([kind, fields]) => ({
    kind,
    tab: tabLabel(kind),
    note: copy.notes[kind],
    fields,
  }))
}

const spScale = [0.5, 1, 2, 3, 5, 8, 13]

interface FakeInputProps {
  label: string
  value: string
  required?: boolean
  requiredLabel: string
}

function FakeInput(props: FakeInputProps) {
  const { label, value, required, requiredLabel } = props

  return (
    <div>
      <p className="mb-1 text-sm font-medium">
        {label}
        {required && <span className="text-ink-soft"> {requiredLabel}</span>}
      </p>
      <p className="truncate rounded-lg border border-input bg-surface px-3 py-2 text-[0.9375rem]">
        {value}
      </p>
    </div>
  )
}

interface FieldViewProps<TSpec> {
  spec: TSpec
  messages: Copy
}

type FieldProps = FieldViewProps<FieldSpec>

function TextField(props: FieldViewProps<TextSpec>) {
  const { spec, messages } = props

  return (
    <FakeInput
      label={spec.label}
      value={spec.value}
      required={spec.required}
      requiredLabel={messages.required}
    />
  )
}

function DurationField(props: FieldViewProps<DurationSpec>) {
  const { spec, messages } = props

  return (
    <FakeInput
      label={messages.duration}
      value={spec.value}
      required
      requiredLabel={messages.required}
    />
  )
}

function RangeField(props: FieldViewProps<RangeSpec>) {
  const { spec, messages } = props

  return (
    <div className="grid grid-cols-2 gap-3">
      <FakeInput
        label={messages.start}
        value={spec.from}
        required
        requiredLabel={messages.required}
      />
      <FakeInput
        label={messages.end}
        value={spec.to}
        required
        requiredLabel={messages.required}
      />
    </div>
  )
}

function StoryPointsField(props: FieldViewProps<StoryPointsSpec>) {
  const { spec, messages } = props

  return (
    <div>
      <p className="mb-1 text-sm font-medium">{messages.storyPoints}</p>
      <div className="flex flex-wrap gap-1.5">
        {spScale.map((points) => {
          const isPicked = points === spec.value

          const pointsClasses = isPicked
            ? 'border-ink bg-ink font-semibold text-white'
            : 'border-line text-ink-soft'

          return (
            <span
              key={points}
              className={cn(
                'min-w-10 rounded-md border px-2 py-1 text-center text-sm',
                pointsClasses,
              )}
            >
              {points}
            </span>
          )
        })}
      </div>
    </div>
  )
}

function TogglesField(props: FieldViewProps<TogglesSpec>) {
  const { messages } = props

  return (
    <ul className="space-y-2 text-sm">
      {messages.toggles.map(([name, value]) => (
        <li
          key={name}
          className="flex items-center justify-between rounded-lg border border-line px-3 py-2"
        >
          <span>{name}</span>
          <span className="font-medium">{value}</span>
        </li>
      ))}
    </ul>
  )
}

type FieldViews = {
  [Kind in DemoField]: ComponentType<
    FieldViewProps<Extract<FieldSpec, FieldKindOf<Kind>>>
  >
}

/** Rejestr: rodzaj pola → komponent, który je rysuje. */
const fieldViews: FieldViews = {
  [DemoField.Text]: TextField,
  [DemoField.StoryPoints]: StoryPointsField,
  [DemoField.Range]: RangeField,
  [DemoField.Duration]: DurationField,
  [DemoField.Toggles]: TogglesField,
}

function Field(props: FieldProps) {
  const { spec, messages } = props

  const View = fieldViews[spec.kind] as ComponentType<FieldProps>

  return <View spec={spec} messages={messages} />
}

export function EntryFormDemo() {
  const messages = useMessages({ dictionary: marketingMessages }).formDemo
  const workTypes = useMessages({ dictionary: commonMessages }).workTypes
  const forms = buildForms({
    copy: messages,
    tabLabel: (kind) => {
      const isCustom = kind === WorkKind.Custom

      const tabLabel = isCustom ? messages.customTab : workTypes[kind]

      return tabLabel
    },
  })
  const [active, setActive] = useState(0)
  const form = forms[active] ?? forms[0]!

  const onKeyDown = (keyboardEvent: KeyboardEvent<HTMLDivElement>) => {
    const keys: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1 }
    let next: number | null = null
    const isNavigationKey = keyboardEvent.key in keys
    if (isNavigationKey) {
      next =
        (active + (keys[keyboardEvent.key] ?? 0) + forms.length) % forms.length
    }

    const isHomeKey = keyboardEvent.key === 'Home'
    if (isHomeKey) {
      next = 0
    }

    const isEndKey = keyboardEvent.key === 'End'
    if (isEndKey) {
      next = forms.length - 1
    }

    const target = next
    const isUnhandledKey = target === null
    if (isUnhandledKey) {
      return
    }

    keyboardEvent.preventDefault()
    setActive(target)
    keyboardEvent.currentTarget
      .querySelectorAll<HTMLButtonElement>('[role="tab"]')
      [target]?.focus()
  }

  return (
    <div className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
      <div
        role="tablist"
        aria-label={messages.tabsLabel}
        onKeyDown={onKeyDown}
        className="scrollbar-on-hover -mx-1 flex gap-1 overflow-x-auto pb-1"
      >
        {forms.map((demoForm, index) => {
          const isActive = index === active

          const buttonTabIndex = isActive ? 0 : -1
          const activeClasses = isActive
            ? 'bg-ink text-white'
            : 'text-ink-soft hover:bg-muted hover:text-ink'

          return (
            <button
              key={demoForm.kind}
              id={`entry-tab-${demoForm.kind}`}
              role="tab"
              type="button"
              aria-selected={index === active}
              aria-controls="entry-form-panel"
              tabIndex={buttonTabIndex}
              onClick={() => setActive(index)}
              className={cn(
                'flex shrink-0 items-center gap-2 rounded-full px-3 py-1.5 text-sm font-medium transition-colors',
                activeClasses,
              )}
            >
              <span
                aria-hidden
                className="size-2 rounded-full"
                style={{ background: workKindColors[demoForm.kind].color }}
              />
              {demoForm.tab}
            </button>
          )
        })}
      </div>

      <div
        id="entry-form-panel"
        role="tabpanel"
        aria-labelledby={`entry-tab-${form.kind}`}
        className="mt-5 space-y-4"
      >
        <p className="text-[0.9375rem] text-ink-soft">{form.note}</p>
        {form.fields.map((spec, index) => (
          <Field
            key={`${form.kind}-${index}`}
            spec={spec}
            messages={messages}
          />
        ))}
        <div className="flex items-center justify-end gap-2 pt-1">
          <span className="inline-flex items-center gap-2 rounded-lg bg-ink px-4 py-2 text-sm font-medium text-white">
            <Check aria-hidden className="size-4" />
            {messages.save}
          </span>
        </div>
      </div>
    </div>
  )
}
