import type { GoalDraft } from '../domain/time-goals'
import { useQuery } from '@tanstack/react-query'
import { Button } from '#/components/ui/button'
import { Select } from '#/components/ui/controls'
import { Input } from '#/components/ui/input'
import { taskTypesQuery } from '#/features/task-types/data/client/queries'
import { parseDuration } from '#/features/time-entries/domain/entries'
import { useFormat, useMessages } from '#/i18n/context'
import { fmt } from '#/i18n/format'
import { settingsMessages } from '#/i18n/messages/settings'
import { Plus, Trash2 } from 'lucide-react'
import { useId } from 'react'

export interface TimeGoalsFieldProps {
  rows: Array<GoalDraft>
  onChange: (rows: Array<GoalDraft>) => void
  showErrors: boolean
}

export interface UpdateProps {
  key: string
  patch: Partial<GoalDraft>
}

/**
 * Cele czasowe sprintu: ile czasu chcesz poświęcić na dany rodzaj pracy
 * (np. Code Review 6h, spotkania najwyżej 8h). Każdy rodzaj pracy raz.
 */
export function TimeGoalsField(props: TimeGoalsFieldProps) {
  const { rows, onChange, showErrors } = props

  const messages = useMessages({ dictionary: settingsMessages }).sprints
    .timeGoals
  const format = useFormat()
  const types = useQuery(taskTypesQuery).data ?? []
  const id = useId()
  const free = types.filter(
    (type) => !rows.some((goalDraft) => goalDraft.taskTypeId === type.id),
  )

  const update = (props: UpdateProps) => {
    const { key, patch } = props

    return onChange(
      rows.map((goalDraft) => {
        const isEditedGoal = goalDraft.key === key

        const updatedGoalDraft = isEditedGoal
          ? { ...goalDraft, ...patch }
          : goalDraft

        return updatedGoalDraft
      }),
    )
  }

  const hasRows = rows.length > 0
  const hasFreeTypes = free.length > 0

  return (
    <fieldset className="space-y-3">
      <legend className="text-sm font-medium">{messages.legend}</legend>
      <p id={`${id}-hint`} className="text-sm text-ink-soft">
        {messages.hint}
      </p>
      {hasRows && (
        <ul className="space-y-2.5">
          {rows.map((row, index) => {
            const type = types.find(
              (workType) => workType.id === row.taskTypeId,
            )
            const minutes = parseDuration({ raw: row.time })
            const showErrorsAndNoMinutes = showErrors && !minutes

            const timeError = showErrorsAndNoMinutes ? messages.timeError : null
            const showErrorsAndNoTaskTypeId = showErrors && !row.taskTypeId

            const typeError = showErrorsAndNoTaskTypeId
              ? messages.typeError
              : null
            const name =
              type?.name ??
              fmt({ template: messages.row, variables: { n: index + 1 } })

            const selectAriaInvalid = typeError ? true : undefined
            const inputAriaInvalid = timeError ? true : undefined

            return (
              <li key={row.key} className="flex flex-wrap items-start gap-2">
                <div className="min-w-40 flex-1">
                  <Select
                    aria-label={fmt({
                      template: messages.typeLabel,
                      variables: { n: index + 1 },
                    })}
                    aria-invalid={selectAriaInvalid}
                    value={row.taskTypeId}
                    onChange={(event) =>
                      update({
                        key: row.key,
                        patch: { taskTypeId: event.target.value },
                      })
                    }
                  >
                    <option value="">{messages.pickType}</option>
                    {types
                      .filter((workType) => {
                        const isSelectable =
                          workType.id === row.taskTypeId ||
                          free.some((freeType) => freeType.id === workType.id)

                        return isSelectable
                      })
                      .map((workType) => (
                        <option key={workType.id} value={workType.id}>
                          {workType.name}
                        </option>
                      ))}
                  </Select>
                  {typeError && (
                    <p className="mt-1 text-sm text-destructive">{typeError}</p>
                  )}
                </div>
                <div className="w-32">
                  <Input
                    aria-label={fmt({
                      template: messages.timeLabel,
                      variables: { name },
                    })}
                    aria-invalid={inputAriaInvalid}
                    aria-describedby={`${id}-hint`}
                    inputMode="text"
                    placeholder="6h"
                    value={row.time}
                    onChange={(event) =>
                      update({
                        key: row.key,
                        patch: { time: event.target.value },
                      })
                    }
                    onBlur={() =>
                      minutes &&
                      update({
                        key: row.key,
                        patch: { time: format.minutes(minutes) },
                      })
                    }
                  />
                  {timeError && (
                    <p className="mt-1 text-sm text-destructive">{timeError}</p>
                  )}
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={fmt({
                    template: messages.remove,
                    variables: { name },
                  })}
                  onClick={() =>
                    onChange(
                      rows.filter((goalDraft) => goalDraft.key !== row.key),
                    )
                  }
                >
                  <Trash2 aria-hidden className="size-4" />
                </Button>
              </li>
            )
          })}
        </ul>
      )}
      {hasFreeTypes && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() =>
            onChange([
              ...rows,
              { key: crypto.randomUUID(), taskTypeId: free[0]!.id, time: '' },
            ])
          }
        >
          <Plus aria-hidden className="size-4" />
          {messages.add}
        </Button>
      )}
    </fieldset>
  )
}
