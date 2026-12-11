import { useCallback, useId, useRef, useState } from 'react'
import type { ClipboardEvent, FormEvent } from 'react'
import { Bug, HelpCircle, ImagePlus, Lightbulb, X } from 'lucide-react'
import { Button } from '#/components/ui/button'
import { Field, Switch, Textarea } from '#/components/ui/controls'
import { Dialog, DialogContent, DialogSize } from '#/components/ui/dialog'
import { useCurrentUser } from '#/features/auth/data/client/session'
import { useMessages } from '#/i18n/context'
import { fmt } from '#/i18n/format'
import { appMessages } from '#/i18n/messages/app'
import { feedbackMessages } from '#/i18n/messages/feedback'
import { cn } from '#/lib/utils'
import { useFeedbackRequests } from '../controllers/open-feedback'
import { useFeedbackForm } from '../controllers/use-feedback'
import { SCREENSHOT_LIMITS } from '../domain/screenshot'
import { FEEDBACK_KINDS } from '../domain/feedback'
import type { FeedbackKind } from '../domain/feedback'

const KIND_ICONS = { bug: Bug, idea: Lightbulb, question: HelpCircle } as const

/** Okno zgłoszenia, otwierane z menu, palety poleceń albo strony Pomoc (openFeedback). */
export function FeedbackDialogHost() {
  const [kind, setKind] = useState<FeedbackKind | null>(null)

  useFeedbackRequests({ onOpen: useCallback((next) => setKind(next), []) })

  if (!kind) {
    return null
  }

  return <FeedbackDialog initialKind={kind} onClose={() => setKind(null)} />
}

interface FeedbackDialogProps {
  initialKind: FeedbackKind
  onClose: () => void
}

function FeedbackDialog(props: FeedbackDialogProps) {
  const { initialKind, onClose } = props

  const messages = useMessages({ dictionary: feedbackMessages }).dialog
  const app = useMessages({ dictionary: appMessages })
  const isDemo = useCurrentUser()?.isDemo === true
  const form = useFeedbackForm({ initialKind, onSent: onClose })

  const submit = (formEvent: FormEvent) => {
    formEvent.preventDefault()
    form.submit()
  }

  // Zrzut wklejony ze schowka (Ctrl+V / Cmd+V) w dowolnym miejscu formularza.
  const paste = (clipboardEvent: ClipboardEvent) => {
    const images = [...clipboardEvent.clipboardData.files].filter((file) =>
      file.type.startsWith('image/'),
    )
    const hasImages = images.length > 0
    if (!hasImages) {
      return
    }

    clipboardEvent.preventDefault()
    form.addScreenshots(images)
  }

  const dialogContentDescription = isDemo ? messages.demo : messages.lead

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        size={DialogSize.Md}
        title={messages.title}
        description={dialogContentDescription}
        closeLabel={app.actions.close}
        footer={
          <>
            <Button variant="outline" onClick={onClose}>
              {app.actions.cancel}
            </Button>
            <Button
              type="submit"
              form="feedback-form"
              disabled={form.sending}
              aria-busy={form.sending}
            >
              {messages.send}
            </Button>
          </>
        }
      >
        <form
          id="feedback-form"
          noValidate
          onSubmit={submit}
          onPaste={paste}
          className="space-y-5"
        >
          <fieldset>
            <legend className="mb-2 text-sm font-medium">
              {messages.kind}
            </legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {FEEDBACK_KINDS.map((kind) => {
                const Icon = KIND_ICONS[kind]
                const checked = form.kind === kind

                const checkedClasses = checked
                  ? 'border-ink bg-surface shadow-sm'
                  : 'border-line hover:border-ink/40'

                return (
                  <label
                    key={kind}
                    title={messages.kindHints[kind]}
                    className={cn(
                      'flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2.5 transition-colors',
                      'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring',
                      checkedClasses,
                    )}
                  >
                    <input
                      type="radio"
                      name="feedback-kind"
                      value={kind}
                      checked={checked}
                      onChange={() => form.setKind(kind)}
                      className="sr-only"
                    />
                    <Icon aria-hidden className="size-4 shrink-0" />
                    <span className="text-sm font-medium">
                      {messages.kinds[kind]}
                    </span>
                  </label>
                )
              })}
            </div>
            <p className="mt-2 text-sm text-ink-soft">
              {messages.kindHints[form.kind]}
            </p>
          </fieldset>

          <Field label={messages.message} error={form.error}>
            {(fieldProps) => (
              <Textarea
                {...fieldProps}
                rows={6}
                maxLength={4000}
                autoFocus
                placeholder={messages.placeholder[form.kind]}
                value={form.message}
                onChange={(event) => form.setMessage(event.target.value)}
              />
            )}
          </Field>

          <ScreenshotPicker form={form} />

          <Switch
            label={messages.context}
            description={fmt({
              template: messages.contextHint,
              variables: {
                page: form.page,
                browser: form.browser,
              },
            })}
            checked={form.withContext}
            onCheckedChange={form.setWithContext}
          />
        </form>
      </DialogContent>
    </Dialog>
  )
}

interface ScreenshotPickerProps {
  form: ReturnType<typeof useFeedbackForm>
}

/** Zrzuty ekranu: wybór plików (albo wklejenie), podglądy i usuwanie przed wysłaniem. */
function ScreenshotPicker(props: ScreenshotPickerProps) {
  const { form } = props

  const messages = useMessages({ dictionary: feedbackMessages }).dialog
    .screenshots
  const input = useRef<HTMLInputElement>(null)
  const hintId = useId()
  const errorId = useId()

  const fieldsetAriaDescribedby = form.screenshotError
    ? `${hintId} ${errorId}`
    : hintId

  return (
    <fieldset aria-describedby={fieldsetAriaDescribedby}>
      <legend className="text-sm font-medium">{messages.label}</legend>
      <p id={hintId} className="mt-1 text-sm text-ink-soft">
        {fmt({
          template: messages.hint,
          variables: { max: SCREENSHOT_LIMITS.perReport },
        })}
      </p>
      <ul className="mt-3 flex flex-wrap gap-3">
        {form.screenshots.map((screenshot, index) => (
          <li key={screenshot.key} className="relative">
            <img
              src={screenshot.preview}
              alt={fmt({
                template: messages.preview,
                variables: { n: index + 1 },
              })}
              className="h-20 w-28 rounded-lg border border-line object-cover"
            />
            <Button
              type="button"
              size="icon"
              variant="outline"
              aria-label={fmt({
                template: messages.remove,
                variables: { n: index + 1 },
              })}
              onClick={() => form.removeScreenshot(screenshot.key)}
              className="absolute -top-2 -right-2 size-7 rounded-full bg-surface"
            >
              <X aria-hidden className="size-3.5" />
            </Button>
          </li>
        ))}
        {form.canAddScreenshot && (
          <li>
            <Button
              type="button"
              variant="outline"
              className="h-20 w-28 flex-col gap-1 text-xs whitespace-normal"
              onClick={() => input.current?.click()}
            >
              <ImagePlus aria-hidden className="size-5" />
              {messages.add}
            </Button>
          </li>
        )}
      </ul>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        multiple
        hidden
        aria-hidden
        tabIndex={-1}
        onChange={(event) => {
          form.addScreenshots([...(event.target.files ?? [])])
          event.target.value = ''
        }}
      />
      {form.screenshotError && (
        <p id={errorId} role="alert" className="mt-2 text-sm text-destructive">
          {form.screenshotError}
        </p>
      )}
    </fieldset>
  )
}
