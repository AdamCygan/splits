import { ColorDot } from '#/components/ui/controls'
import { Panel } from '#/components/ui/panel'
import { useFormat, useMessages } from '#/i18n/context'
import { fmt } from '#/i18n/format'
import { reportsMessages } from '#/i18n/messages/reports'
import type { ReportsViewModel } from '../../controllers/use-reports'

export interface TypeBreakdownProps {
  viewModel: ReportsViewModel
}

/** Podział czasu na rodzaje pracy: pasek udziałów i lista; klik w rodzaj filtruje raport. */
export function TypeBreakdown(props: TypeBreakdownProps) {
  const { viewModel } = props

  const messages = useMessages({ dictionary: reportsMessages })
  const format = useFormat()

  return (
    <Panel title={messages.byType.title} level={3}>
      <div
        role="img"
        aria-label={fmt({
          template: messages.byType.chart,
          variables: {
            list: viewModel.typeRows
              .map(
                (typeRow) =>
                  `${viewModel.typeOf(typeRow.taskTypeId)?.name ?? ''} ${viewModel.percent(typeRow.minutes)}%`,
              )
              .join(', '),
          },
        })}
        className="flex h-3 gap-[3px] overflow-hidden rounded-full"
      >
        {viewModel.typeRows.map((typeRow) => (
          <div
            key={typeRow.taskTypeId}
            style={{
              flexGrow: typeRow.minutes,
              background: viewModel.typeOf(typeRow.taskTypeId)?.color,
            }}
          />
        ))}
      </div>
      <ul className="mt-4 divide-y divide-line">
        {viewModel.typeRows.map((typeRow) => {
          const type = viewModel.typeOf(typeRow.taskTypeId)

          const allWithoutSp = typeRow.withoutSp === typeRow.tasks

          const storyPointsText = allWithoutSp
            ? messages.table.noSp
            : format.sp(typeRow.storyPoints)

          const hasSomeWithoutSp =
            typeRow.withoutSp > 0 && typeRow.withoutSp < typeRow.tasks

          return (
            <li key={typeRow.taskTypeId} className="py-3">
              <div className="flex items-baseline justify-between gap-3">
                <button
                  type="button"
                  aria-pressed={viewModel.typeId === typeRow.taskTypeId}
                  onClick={() => viewModel.toggleType(typeRow.taskTypeId)}
                  className="inline-flex min-h-6 items-center gap-2 rounded text-left font-medium underline-offset-4 hover:underline aria-pressed:underline"
                >
                  <ColorDot color={type?.color ?? 'var(--line)'} />
                  {type?.name}
                </button>
                <span className="font-semibold tabular-nums">
                  {format.minutes(typeRow.minutes)}
                </span>
              </div>
              <p className="mt-0.5 pl-5 text-sm text-ink-soft">
                {fmt({
                  template: messages.byType.share,
                  variables: {
                    pct: viewModel.percent(typeRow.minutes),
                  },
                })}{' '}
                · {storyPointsText} ·{' '}
                {format.plural(messages.byType.tasks, typeRow.tasks)}
                {hasSomeWithoutSp && (
                  <>
                    {' '}
                    (
                    {format.plural(
                      messages.byType.withoutSp,
                      typeRow.withoutSp,
                    )}
                    )
                  </>
                )}
              </p>
            </li>
          )
        })}
      </ul>
    </Panel>
  )
}
