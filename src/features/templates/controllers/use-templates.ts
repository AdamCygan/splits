import { useQuery } from '@tanstack/react-query'
import { useFreePlan } from '#/features/billing/controllers/use-free-plan'
import { FREE_LIMITS } from '#/features/billing/domain/plans'
import {
  markSetupStep,
  SetupStep,
} from '#/features/settings/controllers/setup-progress'
import { useMessages } from '#/i18n/context'
import { appMessages } from '#/i18n/messages/app'
import { settingsMessages } from '#/i18n/messages/settings'
import { useDataMutation } from '#/shared/data/mutations'
import { keys } from '#/shared/data/query-keys'
import { templatesApi } from '../data/api'
import type { QuickTemplate, QuickTemplateInput } from '../data/dto'
import { templatesQuery } from '../data/queries'

export interface TemplatesProps {
  onRemoved: () => void
}

/** Kolejność i usuwanie szablonów oraz limit szablonów w planie Free. */
export function useTemplates(props: TemplatesProps) {
  const { onRemoved } = props

  const messages = useMessages({ dictionary: settingsMessages }).templates
  const count = (useQuery(templatesQuery).data ?? []).length
  const isFree = useFreePlan()
  const reorder = useDataMutation({
    callback: (ids: Array<string>) => templatesApi.reorder(ids),
    options: { invalidate: [keys.templates] },
  })
  const remove = useDataMutation({
    callback: (id: string) => templatesApi.remove(id),
    options: {
      invalidate: [keys.templates],
      success: messages.deleted,
      onSuccess: onRemoved,
    },
  })

  const atLimit = isFree && count >= FREE_LIMITS.quickTemplates

  return {
    reorder,
    remove,
    atLimit,
  }
}

export interface SaveTemplateOptions {
  /** Edytowany szablon albo null dla nowego. */
  template: QuickTemplate | null
  onSaved: () => void
}

/** Zapis szablonu (nowy albo zmiana); krok konfiguracji „szablony” zaliczony. */
export function useSaveTemplate(props: SaveTemplateOptions) {
  const { template, onSaved } = props

  const messages = useMessages({ dictionary: settingsMessages }).templates
  const app = useMessages({ dictionary: appMessages })

  const successMessage = template ? app.status.saved : messages.created

  return useDataMutation({
    callback: (input: QuickTemplateInput) => {
      const request = template
        ? templatesApi.update(template.id, input)
        : templatesApi.create(input)

      return request
    },
    options: {
      invalidate: [keys.templates],
      success: successMessage,
      onSuccess: () => {
        markSetupStep({ step: SetupStep.Templates })
        onSaved()
      },
    },
  })
}
