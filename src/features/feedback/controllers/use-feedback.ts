import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useFormat, useMessages } from '#/i18n/context'
import { fmt } from '#/i18n/format'
import { feedbackMessages } from '#/i18n/messages/feedback'
import { success } from '#/lib/result'
import { useDataMutation } from '#/shared/data/mutations'
import type { FeedbackInput } from '../data/dto'
import { feedbackApi } from '../data/client/api'
import { SCREENSHOT_LIMITS } from '../domain/screenshot'
import { compressScreenshot } from './compress-screenshot'
import { myFeedbackQuery } from '../data/client/queries'
import {
  browserLabel,
  feedbackMessageError,
  feedbackPage,
  feedbackUserAgent,
} from '../domain/feedback'
import type { FeedbackKind } from '../domain/feedback'
import { feedbackKeys } from '#/features/feedback/data/client/query-keys'

export interface FeedbackFormOptions {
  initialKind: FeedbackKind
  onSent: () => void
}

/** Zrzut wybrany w oknie: zmniejszony obraz i podgląd (adres blob: zwalniany po zamknięciu). */
export interface PickedScreenshot {
  key: string
  image: Blob
  preview: string
  width: number
  height: number
}

interface FeedbackSubmission {
  input: FeedbackInput
  screenshots: ReadonlyArray<PickedScreenshot>
}

/** Zgłoszenie, a potem jego zrzuty; nieudany zrzut nie cofa samego zgłoszenia. */
async function sendWithScreenshots(props: FeedbackSubmission) {
  const { input, screenshots } = props

  const sent = await feedbackApi.send(input)
  if (!sent.ok) {
    return sent
  }

  let failed = 0

  for (const screenshot of screenshots) {
    const attached = await feedbackApi.attach(sent.value.id, screenshot.image)
    if (!attached.ok) {
      failed += 1
    }
  }

  return success({ value: { feedback: sent.value, failed } })
}

export interface AddScreenshotsProps {
  files: ReadonlyArray<Blob>
}

/**
 * Okno zgłoszenia: rodzaj, treść, zrzuty ekranu (wybór pliku albo wklejenie), zgoda na
 * dołączenie strony i przeglądarki, wysyłka.
 */
export function useFeedbackForm(props: FeedbackFormOptions) {
  const { initialKind, onSent } = props

  const messages = useMessages({ dictionary: feedbackMessages }).dialog
  const format = useFormat()
  const [kind, setKind] = useState<FeedbackKind>(initialKind)
  const [message, setMessage] = useState('')
  const [withContext, setWithContext] = useState(true)
  const [submitted, setSubmitted] = useState(false)
  const [screenshots, setScreenshots] = useState<Array<PickedScreenshot>>([])
  const [screenshotError, setScreenshotError] = useState<string | null>(null)
  const page = feedbackPage({ path: window.location.pathname })
  const userAgent = feedbackUserAgent({ userAgent: navigator.userAgent })
  const error = feedbackMessageError({ message })

  // Podglądy to adresy blob: zwalniamy je, gdy okno znika.
  const previews = useRef(screenshots)

  previews.current = screenshots
  useEffect(
    () => () => {
      for (const screenshot of previews.current) {
        URL.revokeObjectURL(screenshot.preview)
      }
    },
    [],
  )

  const addScreenshots = async (props: AddScreenshotsProps) => {
    const { files } = props

    setScreenshotError(null)
    const room = SCREENSHOT_LIMITS.perReport - screenshots.length
    const images = files.filter((file) => file.type.startsWith('image/'))
    const isNotImage = images.length < files.length
    if (isNotImage) {
      setScreenshotError(messages.screenshots.notImage)
    }

    const isOverLimit = images.length > room
    if (isOverLimit) {
      setScreenshotError(
        fmt({
          template: messages.screenshots.limit,
          variables: { max: SCREENSHOT_LIMITS.perReport },
        }),
      )
    }

    const picked: Array<PickedScreenshot> = []

    for (const file of images.slice(0, Math.max(0, room))) {
      const compressed = await compressScreenshot({ file })
      if (!compressed) {
        setScreenshotError(messages.screenshots.unreadable)
        continue
      }

      picked.push({
        ...compressed,
        key: crypto.randomUUID(),
        preview: URL.createObjectURL(compressed.image),
      })
    }

    setScreenshots((current) => [...current, ...picked])
  }

  const removeScreenshot = (key: string) => {
    setScreenshotError(null)
    setScreenshots((current) => {
      const removed = current.find((screenshot) => screenshot.key === key)
      if (removed) {
        URL.revokeObjectURL(removed.preview)
      }

      return current.filter((screenshot) => screenshot.key !== key)
    })
  }

  const send = useDataMutation({
    callback: sendWithScreenshots,
    options: {
      invalidate: [feedbackKeys.mine],
      success: (result) => {
        const hasFailed = result.failed > 0

        const successMessage = hasFailed
          ? format.plural(messages.screenshots.partlySent, result.failed)
          : messages.sent

        return successMessage
      },
      onSuccess: onSent,
    },
  })

  const submit = () => {
    setSubmitted(true)

    if (error) {
      return
    }

    const contextPage = withContext ? page : null
    const contextUserAgent = withContext ? userAgent : null

    send.mutate({
      input: {
        kind,
        message: message.trim(),
        page: contextPage,
        userAgent: contextUserAgent,
      },
      screenshots,
    })
  }

  const browser = browserLabel({ userAgent })
  const showsError = submitted && error

  const errorValue = showsError ? messages[error] : null
  const canAddScreenshot = screenshots.length < SCREENSHOT_LIMITS.perReport
  const addScreenshotsValue = (files: ReadonlyArray<Blob>) =>
    void addScreenshots({ files })

  return {
    kind,
    setKind,
    message,
    setMessage,
    withContext,
    setWithContext,
    page,
    browser,
    error: errorValue,
    screenshots,
    screenshotError,
    canAddScreenshot,
    addScreenshots: addScreenshotsValue,
    removeScreenshot,
    sending: send.isPending,
    submit,
  }
}

/** Moje zgłoszenia (strona Pomoc). */
export function useMyFeedback() {
  return useQuery(myFeedbackQuery)
}
