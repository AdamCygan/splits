import { describe, expect, it } from 'vitest'
import type { TaskType } from '../../src/features/task-types/data/dto'
import type { TimeEntry } from '../../src/features/time-entries/data/dto'
import {
  afterSave,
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
} from '../../src/features/time-entries/domain/entry-form'
import { TimeInputMode } from '../../src/features/settings/data/dto'
import {
  WorkKind,
  FieldRequirement,
} from '../../src/features/task-types/domain/work-types'

interface TypeProps {
  patch?: Partial<TaskType>
}

const type = (props: TypeProps = {}): TaskType => {
  const { patch = {} } = props

  return {
    id: 'task',
    kind: WorkKind.Task,
    name: 'Task',
    color: '#4040ff',
    isSystem: true,
    titleLabel: 'Title',
    defaultTitle: '',
    linkRequirement: FieldRequirement.Optional,
    linkLabel: '',
    descriptionRequirement: FieldRequirement.Optional,
    storyPointsRequirement: FieldRequirement.Required,
    defaultStoryPoints: 3,
    defaultTimeInput: TimeInputMode.Range,
    countsAsFocusWork: true,
    sortOrder: 0,
    archivedAt: null,
    ...patch,
  }
}

const meeting = type({
  patch: {
    id: 'meeting',
    kind: WorkKind.Meeting,
    storyPointsRequirement: FieldRequirement.Hidden,
    defaultStoryPoints: null,
    defaultTimeInput: TimeInputMode.Duration,
  },
})

interface EntryProps {
  patch?: Partial<TimeEntry>
}

const entry = (props: EntryProps = {}): TimeEntry => {
  const { patch = {} } = props

  return {
    id: 'e1',
    finishedAt: null,
    taskTypeId: 'task',
    projectId: 'p1',
    title: 'PAY-142 Payment gateway',
    link: 'https://acme.atlassian.net/browse/PAY-142',
    storyPoints: 5,
    workDate: '2026-11-26',
    startTime: '09:00',
    endTime: '10:30',
    durationMinutes: 90,
    note: 'Retry logic',
    overtimeMinutes: 30,
    overtimeNote: 'Release',
    estimateMinutes: 240,
    extensionMinutes: null,
    extensionNote: null,
    running: false,
    paused: false,
    startedAt: null,
    createdAt: '2026-11-26T10:30:00.000Z',
    ...patch,
  }
}

describe('entry form model', () => {
  it('Should start a new draft from the work type and the current time', () => {
    const draft = initialDraft({ entry: null, type: type(), now: 10 * 60 + 5 })

    expect(draft).toMatchObject({
      taskTypeId: 'task',
      mode: TimeInputMode.Range,
      start: '09:35',
      end: '10:05',
      storyPoints: '3',
    })
    expect(
      initialDraft({ entry: null, type: meeting, now: 600 }),
    ).toMatchObject({
      mode: TimeInputMode.Duration,
      storyPoints: '',
    })
  })

  it('Should edit an entry as it was saved', () => {
    const draft = initialDraft({ entry: entry(), type: undefined })

    expect(draft).toMatchObject({
      mode: TimeInputMode.Range,
      start: '09:00',
      end: '10:30',
      storyPoints: '5',
      overtime: true,
      overtimeDuration: '30',
      estimate: '240',
    })
    expect(draftMinutes({ draft })).toBe(90)
  })

  it('Should copy an entry into the next slot without overtime', () => {
    const draft = copyDraft({ source: entry() })

    expect(draft).toMatchObject({
      mode: TimeInputMode.Range,
      start: '10:30',
      end: '12:00',
      overtime: false,
      note: 'Retry logic',
    })
    expect(
      copyDraft({
        source: entry({ patch: { startTime: null, endTime: null } }),
      }).mode,
    ).toBe(TimeInputMode.Duration)
  })

  it('Should turn a draft into API input and a timer start', () => {
    const draft = {
      ...initialDraft({ entry: null, type: type(), now: 600 }),
      title: '  Fix  ',
      duration: '1h 15m',
      mode: TimeInputMode.Duration,
    }
    const input = toInput({
      draft,
      workDate: '2026-11-26',
      spRequirement: FieldRequirement.Required,
    })

    expect(input).toMatchObject({
      title: 'Fix',
      startTime: null,
      endTime: null,
      durationMinutes: 75,
      storyPoints: 3,
      running: false,
    })
    expect(
      toInput({
        draft,
        workDate: '2026-11-26',
        spRequirement: FieldRequirement.Hidden,
      }).storyPoints,
    ).toBeNull()
    const timer = toTimerInput({
      input: toInput({
        draft: { ...draft, mode: TimerMode.Timer, start: '08:00' },
        workDate: '2026-11-26',
        spRequirement: FieldRequirement.Required,
      }),
    })

    expect(timer).toMatchObject({ startTime: '08:00', title: 'Fix' })
    expect(timer).not.toHaveProperty('durationMinutes')
  })

  it('Should fill the default title of a work type and keep a typed one', () => {
    const task = type()
    const review = type({
      patch: {
        id: 'review',
        kind: WorkKind.CodeReview,
        defaultTitle: 'Code review',
        storyPointsRequirement: FieldRequirement.Optional,
        defaultStoryPoints: null,
      },
    })
    const pair = type({
      patch: {
        id: 'pair',
        kind: WorkKind.PairProgramming,
        defaultTitle: 'Pairing',
      },
    })
    const blank = initialDraft({ entry: null, type: task, now: 600 })

    expect(blank.title).toBe('')
    expect(initialDraft({ entry: null, type: review, now: 600 }).title).toBe(
      'Code review',
    )

    const onReview = withType({
      draft: blank,
      next: review,
      editing: false,
      previous: task,
    })

    expect(onReview.title).toBe('Code review')
    // Domyślny tytuł nie blokuje trybu czasu nowego typu.
    expect(onReview.mode).toBe(TimeInputMode.Range)
    // Tytuł domyślny poprzedniego typu zmienia się na domyślny nowego, a pusty zostaje pusty.
    expect(
      withType({
        draft: onReview,
        next: pair,
        editing: false,
        previous: review,
      }).title,
    ).toBe('Pairing')
    expect(
      withType({
        draft: onReview,
        next: task,
        editing: false,
        previous: review,
      }).title,
    ).toBe('')
    // Tytuł wpisany ręcznie zostaje, tak samo przy edycji wpisu.
    const typed = { ...onReview, title: 'CR !512 Refund flow' }

    expect(
      withType({ draft: typed, next: pair, editing: false, previous: review })
        .title,
    ).toBe('CR !512 Refund flow')
    expect(
      withType({ draft: blank, next: review, editing: true, previous: task })
        .title,
    ).toBe('')
  })

  it('Should switch type, mode and quick logs', () => {
    const draft = initialDraft({ entry: null, type: type(), now: 600 })

    expect(withType({ draft, next: meeting, editing: false })).toMatchObject({
      taskTypeId: 'meeting',
      mode: TimeInputMode.Duration,
      storyPoints: '',
    })
    // Edycja zostawia SP wpisu.
    expect(withType({ draft, next: meeting, editing: true }).storyPoints).toBe(
      '3',
    )
    // Z godzin na czas trwania: policzone minuty przechodzą do pola.
    expect(
      withMode({
        draft,
        mode: TimeInputMode.Duration,
        options: { now: '10:00' },
      }).duration,
    ).toBe('30')
    expect(
      withMode({ draft, mode: TimerMode.Timer, options: { now: '10:02' } })
        .start,
    ).toBe('10:02')
    expect(
      withQuickLog({
        draft,
        type: meeting,
        minutes: 45,
        options: { now: '10:00', editing: false },
      }),
    ).toMatchObject({
      taskTypeId: 'meeting',
      mode: TimeInputMode.Duration,
      duration: '45',
    })
    expect(
      withQuickLog({
        draft,
        type: type(),
        minutes: TimerMode.Timer,
        options: { now: '10:07', editing: false },
      }),
    ).toMatchObject({ mode: TimerMode.Timer, start: '10:07' })
  })

  it('Should take a task from search, or a title and mode from the palette', () => {
    const draft = initialDraft({ entry: null, type: type(), now: 600 })

    expect(
      withPrefill({
        draft,
        prefill: { key: 1, entry: entry() },
        options: { timerAllowed: true, now: '10:00' },
      }),
    ).toMatchObject({
      title: 'PAY-142 Payment gateway',
      link: 'https://acme.atlassian.net/browse/PAY-142',
      projectId: 'p1',
      estimate: '240',
      // czas zostaje z formularza
      start: draft.start,
    })
    expect(
      withPrefill({
        draft,
        prefill: { key: 2, title: 'Docs', mode: TimerMode.Timer },
        options: { timerAllowed: false, now: '10:00' },
      }),
    ).toMatchObject({ title: 'Docs', mode: TimeInputMode.Duration })
  })

  it('Should continue where the saved entry ended', () => {
    const draft = {
      ...initialDraft({ entry: null, type: type(), now: 600 }),
      start: '09:00',
      end: '10:00',
    }

    expect(afterSave({ draft, type: type() })).toMatchObject({
      start: '10:00',
      end: '10:30',
      title: '',
    })
  })

  it('Should offer time modes and keep an outdated SP value selectable', () => {
    expect(timeModesFor({ entry: null, timerAllowed: true })).toEqual([
      'range',
      'duration',
      TimerMode.Timer,
    ])
    expect(timeModesFor({ entry: null, timerAllowed: false })).toEqual([
      'range',
      'duration',
    ])
    expect(
      timeModesFor({
        entry: entry({ patch: { running: true } }),
        timerAllowed: false,
      }),
    ).toEqual([TimerMode.Timer, 'range'])
    const scale = [
      { id: 'a', points: 1, maxMinutes: 60 },
      { id: 'b', points: 3, maxMinutes: 240 },
    ]

    expect(
      scaleWithValue({ scale, points: 2 }).map(
        (spScaleStep) => spScaleStep.points,
      ),
    ).toEqual([1, 2, 3])
    expect(scaleWithValue({ scale, points: 3 })).toHaveLength(2)
  })
})
