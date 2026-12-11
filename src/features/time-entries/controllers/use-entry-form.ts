import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { selectable } from '#/shared/domain/archive'
import { entriesApi } from '../data/client/api'
import type { TaskType } from '#/features/task-types/data/dto'
import type {
  TimeEntry,
  TimeEntryInput,
  TimerStartInput,
} from '#/features/time-entries/data/dto'
import { nowTimeIn, todayIn } from '#/shared/domain/dates'
import {
  isFutureStart,
  validateEntry,
  EntryField,
  EntryIssueCode,
} from '#/features/time-entries/domain/entries'
import type { EntryIssue } from '#/features/time-entries/domain/entries'
import { extractTaskKey } from '#/features/task-types/domain/rules'
import { suggestPoints } from '#/features/story-points/domain/sp-scale'
import { mutationFieldError, useDataMutation } from '#/shared/data/mutations'
import { projectsQuery } from '#/features/projects/data/client/queries'
import { scaleQuery } from '#/features/story-points/data/client/queries'
import { settingsQuery } from '#/features/settings/data/client/queries'
import { taskTypesQuery } from '#/features/task-types/data/client/queries'
import { useFormat, useMessages } from '#/i18n/context'
import { fmt } from '#/i18n/format'
import type { SavedEntry } from '../data/dto'
import type { R } from '#/shared/data/http'
import { entriesMessages } from '#/i18n/messages/entries'
import {
  afterSave,
  afterTimerStart,
  copyDraft,
  draftMinutes,
  initialDraft,
  scaleWithValue,
  TimerMode,
  timeModesFor,
  toInput,
  toTimerInput,
  withMode,
  withPrefill,
  withQuickLog,
  withType,
} from '../domain/entry-form'
import type { Draft, DraftMode, EntryPrefill } from '../domain/entry-form'
import { TimeInputMode } from '#/features/settings/data/dto'
import { entryKeys } from '#/features/time-entries/data/client/query-keys'

export interface EntryFormProps {
  workDate: string
  entry?: TimeEntry | null
  /** Id formularza, gdy przycisk zapisu jest poza nim (stopka okna dialogowego). */
  formId?: string
  hideSubmit?: boolean
  focusNotes?: boolean
  onSaved?: (entry: TimeEntry) => void
  /**
   * Kopia istniejącego wpisu: formularz startuje z jego danymi, a zapis tworzy nowy wpis.
   * Wpis z godzinami dostaje kolejny przedział (od końca oryginału, tyle samo czasu).
   */
  copyOf?: TimeEntry | null
  /** Zadanie z wyszukiwarki albo palety (całe zadanie albo sam tytuł i tryb). */
  prefill?: EntryPrefill | null
}

/** Czy dane potrzebne do startu formularza (typy, skala, projekty) są już wczytane. */
export function useEntryFormReady() {
  return [
    useQuery(taskTypesQuery),
    useQuery(scaleQuery),
    useQuery(projectsQuery),
  ].every((query) => query.isSuccess)
}

export interface MessageForProps {
  issue: EntryIssue
}

export interface TypeOfProps {
  currentDraft: Draft
}

/**
 * ViewModel formularza wpisu (VM w MVVM): dane z serwera, stan szkicu, walidacja,
 * zapis i start timera. Widok dostaje gotowe wartości i akcje, nie liczy niczego sam.
 * Przejścia stanu są czystymi funkcjami w `model.ts`.
 */
export function useEntryFormViewModel(props: EntryFormProps) {
  const { workDate, entry = null, onSaved, prefill, copyOf = null } = props

  const messages = useMessages({ dictionary: entriesMessages })
  const format = useFormat()
  const userId = useId()
  const types = selectable({
    items: useQuery(taskTypesQuery).data ?? [],
    currentId: entry?.taskTypeId,
  })
  const projects = selectable({
    items: useQuery(projectsQuery).data ?? [],
    currentId: entry?.projectId,
  })
  const scale = useQuery(scaleQuery).data ?? []
  const timeZone = useQuery(settingsQuery).data?.timezone
  const nowTime = () => nowTimeIn({ timeZone })
  // Timer liczy czas od teraz, więc nowy wpis z timerem jest możliwy tylko dziś.
  const timerAllowed = workDate === todayIn({ timeZone })
  const editing = entry !== null

  const [draft, setDraft] = useState<Draft>(() => {
    const startingDraft = copyOf
      ? copyDraft({ source: copyOf })
      : initialDraft({ entry, type: types[0] })

    return startingDraft
  })
  const [submitted, setSubmitted] = useState(false)
  const [customFor, setCustomFor] = useState<TaskType | null>(null)
  const titleRef = useRef<HTMLInputElement>(null)
  const focusTitle = () => titleRef.current?.focus()

  // Zmiana dnia na przeszły w trakcie wypełniania: timer przechodzi na „czas trwania”.
  useEffect(() => {
    const isTimerNotAllowed =
      !timerAllowed && !editing && draft.mode === TimerMode.Timer
    if (isTimerNotAllowed) {
      setDraft((currentDraft) => ({
        ...currentDraft,
        mode: TimeInputMode.Duration,
      }))
    }
  }, [timerAllowed, editing, draft.mode])

  // Wybór z wyszukiwarki lub palety: tylko przy nowym kluczu, nie przy każdym renderze.
  const prefillKey = prefill?.key

  useEffect(() => {
    if (!prefill) {
      return
    }

    setDraft((currentDraft) =>
      withPrefill({
        draft: currentDraft,
        prefill,
        options: { timerAllowed, now: nowTime() },
      }),
    )
    focusTitle()

    if (!prefill.entry) {
      titleRef.current?.scrollIntoView({ block: 'center' })
    }
  }, [prefillKey])

  const type =
    types.find((archivable) => archivable.id === draft.taskTypeId) ?? types[0]

  const save = useDataMutation({
    callback: (input: TimeEntryInput): R<SavedEntry> => {
      const request = entry
        ? entriesApi.update(entry.id, input)
        : entriesApi.create(input)

      return request
    },
    options: {
      invalidate: [entryKeys.all],
      success: (saved) => {
        if (entry) {
          const trimmed = saved.trimmed ?? []
          const [only] = trimmed
          const isSeveralTrimmed = trimmed.length > 1
          if (isSeveralTrimmed) {
            return fmt({
              template: messages.form.updatedTrimmedMany,
              variables: { n: trimmed.length },
            })
          }

          if (only) {
            return fmt({
              template: messages.form.updatedTrimmed,
              variables: {
                name: only.title,
                from: format.time(only.startTime),
                to: format.time(only.endTime),
              },
            })
          }

          return messages.form.updated
        }

        const interrupted = saved.interrupted ?? null
        if (interrupted) {
          const interruptedTemplate = interrupted.resumed
            ? messages.form.savedPausing
            : messages.form.savedPaused

          return fmt({
            template: interruptedTemplate,
            variables: {
              name: interrupted.title,
              from: format.time(interrupted.from),
              to: format.time(interrupted.to),
            },
          })
        }

        const savedLabel = copyOf
          ? messages.form.duplicated
          : messages.form.saved

        return savedLabel
      },
      onSuccess: (saved) => {
        onSaved?.(saved)

        if (!editing) {
          setDraft((currentDraft) => afterSave({ draft: currentDraft, type }))
          setSubmitted(false)
          focusTitle()
        }
      },
    },
  })

  const startTimer = useDataMutation({
    callback: (input: TimerStartInput) => entriesApi.start(input),
    options: {
      invalidate: [entryKeys.all],
      success: messages.form.timerStarted,
      onSuccess: (result) => {
        if (result.stopped) {
          toast(
            fmt({
              template: messages.form.previousStopped,
              variables: {
                name: result.stopped.title,
                time: format.minutes(result.stopped.durationMinutes),
              },
            }),
          )
        }

        onSaved?.(result.started)
        setDraft((currentDraft) =>
          afterTimerStart({ draft: currentDraft, type }),
        )
        setSubmitted(false)
        focusTitle()
      },
    },
  })

  // Dane pochodne: wszystko, co widok pokazuje, liczone w jednym miejscu.
  const input = type
    ? toInput({
        draft: { ...draft, taskTypeId: type.id },
        workDate,
        spRequirement: type.storyPointsRequirement,
      })
    : null
  const hasTypeAndHasInput = type && input

  const issues: Array<EntryIssue> = hasTypeAndHasInput
    ? validateEntry({ input, type })
    : []
  const startsInFuture =
    draft.mode === TimerMode.Timer &&
    !issues.some((entryIssue) => entryIssue.field === EntryField.Time) &&
    isFutureStart({ startTime: draft.start, nowTime: nowTime() })
  if (startsInFuture) {
    issues.push({ field: EntryField.Time, code: EntryIssueCode.Future })
  }

  const minutes = draftMinutes({ draft })
  const isEmpty = draft.storyPoints === ''

  const chosenSp = isEmpty ? null : Number(draft.storyPoints)
  const startsTimer = draft.mode === TimerMode.Timer && !editing

  const messageFor = (props: MessageForProps): string => {
    const { issue } = props

    const group = messages.issues[
      issue.field as keyof typeof messages.issues
    ] as Record<string, string> | undefined

    return group?.[issue.code] ?? messages.issues.time.invalid
  }

  /** Komunikat błędu pola po pierwszej próbie zapisu (walidacja albo odpowiedź serwera). */
  const issueText = (field: EntryField) => {
    if (!submitted) {
      return null
    }

    const issue = issues.find((entryIssue) => entryIssue.field === field)
    if (issue) {
      return messageFor({ issue })
    }

    return mutationFieldError({ error: save.error, field })
  }

  const fieldId = (field: string) => `${userId}-${field}`

  /** aria-describedby: błąd pola i (opcjonalnie) jego podpowiedź. */
  const describedBy = (field: EntryField, hint?: boolean) => {
    const hasIssue = issueText(field)

    const errorId = hasIssue ? `${fieldId(field)}-error` : null
    const hintItem = hint ? `${fieldId(field)}-hint` : null

    return [errorId, hintItem].filter(Boolean).join(' ') || undefined
  }

  const update = (patch: Partial<Draft>) =>
    setDraft((currentDraft) => ({ ...currentDraft, ...patch }))

  const typeOf = (props: TypeOfProps) => {
    const { currentDraft } = props

    return types.find((candidate) => candidate.id === currentDraft.taskTypeId)
  }

  const quickLog = (next: TaskType, value: number | TimerMode.Timer) => {
    setDraft((currentDraft) =>
      withQuickLog({
        draft: currentDraft,
        type: next,
        minutes: value,
        options: {
          now: nowTime(),
          editing,
          previous: typeOf({ currentDraft }),
        },
      }),
    )
    // Po zamknięciu menu/okna Radix oddaje fokus; tytuł przejmuje go chwilę później.
    window.setTimeout(focusTitle, 30)
  }

  const submit = (formEvent: FormEvent) => {
    formEvent.preventDefault()
    setSubmitted(true)

    if (!input) {
      return
    }

    const hasIssues = issues.length > 0
    if (hasIssues) {
      document.getElementById(fieldId(issues[0]!.field))?.focus()

      return
    }

    if (startsTimer) {
      startTimer.mutate(toTimerInput({ input }))
    } else {
      save.mutate(input)
    }
  }

  /** Ctrl/⌘+Enter zapisuje z dowolnego pola. */
  const onKeyDown = (keyboardEvent: KeyboardEvent<HTMLFormElement>) => {
    const isSaveShortcut =
      keyboardEvent.key === 'Enter' &&
      (keyboardEvent.ctrlKey || keyboardEvent.metaKey)
    if (isSaveShortcut) {
      keyboardEvent.preventDefault()
      keyboardEvent.currentTarget.requestSubmit()
    }
  }

  const overtimeMinutes = input?.overtimeMinutes ?? null
  const suggestedSp = minutes ? suggestPoints({ steps: scale, minutes }) : null
  const spOptions = scaleWithValue({ scale, points: chosenSp })
  const taskKey = draft.link ? extractTaskKey({ url: draft.link }) : null
  const timeOptions = timeModesFor({ entry, timerAllowed }).map((value) => ({
    value,
    label: messages.form.timeModes[value],
  }))
  const pending = save.isPending || startTimer.isPending
  const changeType = (next: TaskType) =>
    setDraft((currentDraft) =>
      withType({
        draft: currentDraft,
        next,
        editing,
        previous: typeOf({ currentDraft }),
      }),
    )
  const setMode = (mode: DraftMode) =>
    setDraft((currentDraft) =>
      withMode({
        draft: currentDraft,
        mode,
        options: {
          now: nowTime(),
          entryStart: entry?.startTime,
        },
      }),
    )
  const startNow = () => update({ start: nowTime() })
  const closeCustom = () => setCustomFor(null)

  return {
    messages,
    format,
    userId,
    fieldId,
    titleRef,
    // dane
    types,
    projects,
    type,
    draft,
    editing,
    timerAllowed,
    startsTimer,
    minutes,
    overtimeMinutes,
    suggestedSp,
    chosenSp,
    spOptions,
    taskKey,
    timeOptions,
    pending,
    customFor,
    // walidacja
    issueText,
    describedBy,
    // akcje
    update,
    changeType,
    setMode,
    startNow,
    quickLog,
    openCustom: setCustomFor,
    closeCustom,
    submit,
    onKeyDown,
  }
}

export type EntryFormViewModel = ReturnType<typeof useEntryFormViewModel>
