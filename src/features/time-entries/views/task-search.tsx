import { useQuery } from '@tanstack/react-query'
import { FileText, FormInput, Play, Search, X } from 'lucide-react'
import { useDeferredValue, useId, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { Link } from '@tanstack/react-router'
import { Button, buttonVariants } from '#/components/ui/button'
import { Badge, BadgeTone } from '#/components/ui/controls'
import { Input } from '#/components/ui/input'
import { TaskLink } from '#/features/tasks/views/task-link'
import type {
  TaskSearchResult,
  TimeEntry,
} from '#/features/time-entries/data/dto'
import { taskTypesQuery } from '#/features/task-types/data/client/queries'
import { useFormat, useI18n, useMessages } from '#/i18n/context'
import { fmt, formatDate } from '#/i18n/format'
import { entriesMessages } from '#/i18n/messages/entries'
import { cn } from '#/lib/utils'
import { useResumeTask } from '../controllers/use-timer'
import { taskSearchQuery } from '../data/client/queries'

export interface TaskSearchProps {
  isToday: boolean
  onUse: (entry: TimeEntry) => void
}

export interface TypeOfProps {
  taskSearchResult: TaskSearchResult
}

export interface MetaProps {
  taskSearchResult: TaskSearchResult
}

export interface ChooseProps {
  taskSearchResult: TaskSearchResult | undefined
}

/**
 * Wyszukiwarka zadań nad formularzem: dowolne zadanie, także zakończone, po tytule albo
 * linku. Wybrane można kontynuować od razu (nowa sesja z timerem) albo wpisać w formularz.
 */
export function TaskSearch(props: TaskSearchProps) {
  const { isToday, onUse } = props

  const messages = useMessages({ dictionary: entriesMessages }).search
  const format = useFormat()
  const { locale } = useI18n()
  const id = useId()
  const types = useQuery(taskTypesQuery).data ?? []
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [selected, setSelected] = useState<TaskSearchResult | null>(null)
  const deferredQuery = useDeferredValue(query.trim())
  const search = useQuery(taskSearchQuery({ query: deferredQuery }))
  const isLongQuery = deferredQuery.length >= 2

  const results = isLongQuery ? (search.data ?? []) : []
  const resume = useResumeTask()
  const expanded = open && deferredQuery.length >= 2

  const typeOf = (props: TypeOfProps) => {
    const { taskSearchResult } = props

    return types.find((type) => type.id === taskSearchResult.entry.taskTypeId)
  }

  const meta = (props: MetaProps) => {
    const { taskSearchResult } = props

    return [
      typeOf({ taskSearchResult })?.name,
      fmt({
        template: messages.last,
        variables: {
          date: formatDate({
            locale,
            date: taskSearchResult.lastDate,
            options: {
              day: 'numeric',
              month: 'short',
            },
          }),
        },
      }),
      format.minutes(taskSearchResult.workedMinutes),
    ]
      .filter(Boolean)
      .join(', ')
  }

  const choose = (props: ChooseProps) => {
    const { taskSearchResult } = props

    if (!taskSearchResult) {
      return
    }

    setSelected(taskSearchResult)
    setOpen(false)
    setQuery('')
  }

  const onKeyDown = (keyboardEvent: KeyboardEvent<HTMLInputElement>) => {
    const isArrowKey =
      keyboardEvent.key === 'ArrowDown' || keyboardEvent.key === 'ArrowUp'
    const activeResult = expanded ? results[active] : undefined
    const picksResult = keyboardEvent.key === 'Enter' && activeResult
    const isEscape = keyboardEvent.key === 'Escape'
    if (isArrowKey) {
      keyboardEvent.preventDefault()
      setOpen(true)
      const isArrowDown = keyboardEvent.key === 'ArrowDown'

      const step = isArrowDown ? 1 : -1

      setActive((currentActive) => {
        const currentActiveValue = results.length
          ? (currentActive + step + results.length) % results.length
          : 0

        return currentActiveValue
      })
    } else if (picksResult) {
      keyboardEvent.preventDefault()
      choose({ taskSearchResult: activeResult })
    } else if (isEscape) {
      if (expanded) {
        setOpen(false)
      } else {
        setQuery('')
      }
    }
  }

  const hasExpandedAndHasResults = expanded && results[active]

  const inputAriaActivedescendant = hasExpandedAndHasResults
    ? `${id}-opt-${active}`
    : undefined
  const noResults = results.length === 0

  const noneLabel = search.isFetching ? messages.searching : messages.none

  const resultsView = noResults ? (
    <li role="presentation" className="px-3 py-2.5 text-sm text-ink-soft">
      {noneLabel}
    </li>
  ) : (
    results.map((result, index) => {
      const runningView = result.running ? (
        <Badge tone={BadgeTone.Muted}>{messages.running}</Badge>
      ) : (
        result.finished && (
          <Badge tone={BadgeTone.Success}>{messages.done}</Badge>
        )
      )

      return (
        <li
          key={result.entry.id}
          id={`${id}-opt-${index}`}
          role="option"
          aria-selected={index === active}
          // mousedown zamiast click: pole nie traci fokusu przed wyborem.
          onMouseDown={(event) => {
            event.preventDefault()
            choose({ taskSearchResult: result })
          }}
          onMouseEnter={() => setActive(index)}
          className={cn(
            'flex cursor-pointer items-start gap-2.5 px-3 py-2',
            index === active && 'bg-muted',
          )}
        >
          <span
            aria-hidden
            className="mt-1.5 size-2.5 shrink-0 rounded-full"
            style={{
              background: typeOf({ taskSearchResult: result })?.color,
            }}
          />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium">
              {result.entry.title}
            </span>
            <span className="block truncate text-sm text-ink-soft">
              {meta({ taskSearchResult: result })}
            </span>
          </span>
          {runningView}
        </li>
      )
    })
  )
  const optionalLink: Record<string, string> = selected?.entry.link
    ? { link: selected.entry.link }
    : {}

  const isTodayAndNoRunning = isToday && !selected?.running

  return (
    <div className="mb-5">
      <label htmlFor={`${id}-input`} className="text-sm font-medium">
        {messages.label}
      </label>
      <div className="relative mt-1.5">
        <Search
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-soft"
        />
        <Input
          id={`${id}-input`}
          role="combobox"
          aria-expanded={expanded}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={inputAriaActivedescendant}
          autoComplete="off"
          placeholder={messages.placeholder}
          className="pl-9"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setOpen(true)
            setActive(0)
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
        />
        {expanded && (
          <ul
            id={`${id}-list`}
            role="listbox"
            aria-label={messages.results}
            className="absolute inset-x-0 top-full z-30 mt-1 max-h-80 overflow-y-auto rounded-xl border border-line bg-surface py-1 shadow-lg"
          >
            {resultsView}
          </ul>
        )}
      </div>

      {selected && (
        <div
          role="group"
          aria-label={fmt({
            template: messages.selected,
            variables: { name: selected.entry.title },
          })}
          className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-line bg-muted/40 px-3 py-2.5"
        >
          <span className="min-w-0 flex-1 basis-48">
            <TaskLink
              task={selected.entry}
              label={fmt({
                template: messages.detailsNamed,
                variables: { name: selected.entry.title },
              })}
              className="block truncate font-medium"
            >
              {selected.entry.title}
            </TaskLink>
            <span className="block text-sm text-ink-soft">
              {meta({ taskSearchResult: selected })}
              {selected.finished && `, ${messages.doneLower}`}
            </span>
          </span>
          <span className="flex flex-wrap gap-2">
            {isTodayAndNoRunning && (
              <Button
                size="sm"
                disabled={resume.isPending}
                onClick={() =>
                  resume.mutate(selected.entry.id, {
                    onSuccess: () => setSelected(null),
                  })
                }
              >
                <Play aria-hidden className="size-4" />
                {messages.continue}
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                onUse(selected.entry)
                setSelected(null)
              }}
            >
              <FormInput aria-hidden className="size-4" />
              {messages.use}
            </Button>
            <Link
              to="/app/task"
              search={{
                type: selected.entry.taskTypeId,
                title: selected.entry.title,
                ...optionalLink,
              }}
              className={buttonVariants({ size: 'sm', variant: 'outline' })}
            >
              <FileText aria-hidden className="size-4" />
              {messages.details}
            </Link>
            <Button
              size="icon"
              variant="ghost"
              className="size-8"
              aria-label={messages.clear}
              onClick={() => setSelected(null)}
            >
              <X aria-hidden className="size-4" />
            </Button>
          </span>
        </div>
      )}
    </div>
  )
}
