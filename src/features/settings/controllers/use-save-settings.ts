import { useApplyMutation } from '#/features/workspaces/controllers/use-apply-mutation'
import { useMessages } from '#/i18n/context'
import { appMessages } from '#/i18n/messages/app'
import { settingsMessages } from '#/i18n/messages/settings'
import { useQuery } from '@tanstack/react-query'
import { settingsQuery } from '../data/client/queries'
import { workdayChanged } from '../domain/workday'
import { settingsApi } from '../data/client/api'
import type { UserSettings } from '../data/dto'
import { markSetupStep } from './setup-progress'
import { SetupStep } from '#/features/settings/controllers/setup-progress'
import { ApplyKind } from '#/features/workspaces/domain/workspaces'
import { settingsKeys } from '#/features/settings/data/client/query-keys'
import { sprintKeys } from '#/features/sprints/data/client/query-keys'

/** Zapis dnia pracy (cel, dni, zaokrąglanie, przypomnienia); sprinty liczą się od nowa. */
export function useSaveWorkday() {
  const app = useMessages({ dictionary: appMessages })
  const { data: current } = useQuery(settingsQuery)

  return useApplyMutation({
    kind: ApplyKind.Workday,
    callback: settingsApi.update,
    options: {
      invalidate: [settingsKeys.all, sprintKeys.all],
      success: app.status.saved,
      onSuccess: () => markSetupStep({ step: SetupStep.Workday }),
      // Sama strefa, początek tygodnia czy przypomnienie należą do konta: wtedy nie pytamy.
      asks: (next) =>
        !current || workdayChanged({ before: current, after: next }),
    },
  })
}

export interface SaveSummaryTemplateProps {
  settings: UserSettings
}

/** Zapis szablonu podsumowania zadania (null = domyślny szablon dla języka). */
export function useSaveSummaryTemplate(props: SaveSummaryTemplateProps) {
  const { settings } = props

  const messages = useMessages({ dictionary: settingsMessages }).summaries

  return useApplyMutation({
    kind: ApplyKind.Workday,
    callback: (template: string | null, apply) =>
      settingsApi.update({ ...settings, summaryTemplate: template }, apply),
    options: { invalidate: [settingsKeys.all], success: messages.saved },
  })
}
