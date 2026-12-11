import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { RotateCcw } from 'lucide-react'
import { Button } from '#/components/ui/button'
import { Textarea } from '#/components/ui/controls'
import type { UserSettings } from '#/features/settings/data/dto'
import {
  SUMMARY_PLACEHOLDERS,
  SUMMARY_TEMPLATE_MAX,
  renderSummary,
  unknownPlaceholders,
} from '#/features/tasks/domain/summary'
import type { SummaryPlaceholder } from '#/features/tasks/domain/summary'
import {
  defaultSummaryTemplate,
  sampleValues,
} from '#/features/time-entries/domain/summary'
import { useI18n, useMessages } from '#/i18n/context'
import { fmt } from '#/i18n/format'
import { settingsMessages } from '#/i18n/messages/settings'
import { settingsQuery } from '../data/client/queries'
import { QueryView, SaveBar, SectionHeader, SettingsCard } from './ui'
import { useUnsavedWarning } from '#/shared/controllers/use-unsaved-warning'
import { useSaveSummaryTemplate } from '../controllers/use-save-settings'

export function SummarySettings() {
  const messages = useMessages({ dictionary: settingsMessages }).summaries

  return (
    <div>
      <SectionHeader title={messages.title} lead={messages.lead} />
      <QueryView query={settingsQuery} skeletonRows={4}>
        {(settings) => <TemplateEditor settings={settings} />}
      </QueryView>
    </div>
  )
}

interface TemplateEditorProps {
  settings: UserSettings
}

interface InsertProps {
  name: SummaryPlaceholder
}

function TemplateEditor(props: TemplateEditorProps) {
  const { settings } = props

  const messages = useMessages({ dictionary: settingsMessages }).summaries
  const { locale } = useI18n()
  const fallback = defaultSummaryTemplate({ locale })
  const saved = settings.summaryTemplate ?? fallback
  const [value, setValue] = useState(saved)
  const [submitted, setSubmitted] = useState(false)
  const ref = useRef<HTMLTextAreaElement>(null)

  useEffect(() => setValue(saved), [saved])

  const save = useSaveSummaryTemplate({ settings })

  const dirty = value !== saved

  useUnsavedWarning({ dirty })
  const tooLong = value.length > SUMMARY_TEMPLATE_MAX
  const unknown = unknownPlaceholders({ template: value })
  const preview = renderSummary({
    template: value,
    values: sampleValues({ locale }),
  })

  /** Wstawia {pole} w miejscu kursora i zostawia kursor za nim. */
  const insert = (props: InsertProps) => {
    const { name } = props

    const element = ref.current
    const token = `{${name}}`
    const start = element?.selectionStart ?? value.length
    const end = element?.selectionEnd ?? value.length
    const next = value.slice(0, start) + token + value.slice(end)

    setValue(next)
    requestAnimationFrame(() => {
      element?.focus()
      element?.setSelectionRange(start + token.length, start + token.length)
    })
  }

  const onSubmit = (formEvent: FormEvent) => {
    formEvent.preventDefault()
    setSubmitted(true)

    if (tooLong) {
      return
    }

    // Szablon równy domyślnemu zapisujemy jako null: zmieni się razem z językiem.
    const isDefaultTemplate = value.trim() === fallback

    const variables = isDefaultTemplate ? null : value

    save.mutate(variables)
  }

  const showsTooLong = submitted && tooLong

  const textareaAriaInvalid = showsTooLong ? true : undefined
  const paragraphClassName = showsTooLong
    ? 'mt-1.5 text-sm text-destructive'
    : 'mt-1.5 text-sm text-ink-soft'
  const hintText = showsTooLong
    ? messages.tooLong
    : unknown.length
      ? fmt({
          template: messages.unknown,
          variables: {
            names: unknown.map((placeholder) => `{${placeholder}}`).join(', '),
          },
        })
      : `${value.length}/${SUMMARY_TEMPLATE_MAX}`

  return (
    <form noValidate onSubmit={onSubmit} className="space-y-6">
      <SettingsCard
        title={messages.editorTitle}
        lead={messages.editorLead}
        actions={
          <Button
            type="button"
            variant="outline"
            onClick={() => setValue(fallback)}
            disabled={value === fallback}
          >
            <RotateCcw aria-hidden className="size-4" />
            {messages.reset}
          </Button>
        }
      >
        <div
          role="group"
          aria-label={messages.fieldsLabel}
          className="flex flex-wrap gap-1.5"
        >
          {SUMMARY_PLACEHOLDERS.map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => insert({ name })}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-sm hover:border-ink/40"
            >
              <code className="font-mono text-xs text-ink-soft">{`{${name}}`}</code>
              <span className="font-medium">{messages.fields[name]}</span>
            </button>
          ))}
        </div>
        <label
          htmlFor="summary-template"
          className="mt-5 block text-sm font-medium"
        >
          {messages.label}
        </label>
        <Textarea
          ref={ref}
          id="summary-template"
          rows={7}
          spellCheck
          className="mt-2 font-mono text-sm leading-relaxed"
          aria-invalid={textareaAriaInvalid}
          aria-describedby="summary-template-status"
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
        <p id="summary-template-status" className={paragraphClassName}>
          {hintText}
        </p>
      </SettingsCard>

      <SettingsCard title={messages.previewTitle} lead={messages.previewLead}>
        <pre
          aria-live="polite"
          className="rounded-lg border border-line bg-muted/40 px-4 py-3 font-mono text-sm leading-relaxed whitespace-pre-wrap text-ink"
        >
          {preview}
        </pre>
      </SettingsCard>

      <SaveBar
        dirty={dirty}
        saving={save.isPending}
        onDiscard={() => {
          setValue(saved)
          setSubmitted(false)
        }}
      />
    </form>
  )
}
