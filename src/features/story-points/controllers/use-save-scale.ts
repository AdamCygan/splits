import { useApplyMutation } from '#/features/workspaces/controllers/use-apply-mutation'
import {
  markSetupStep,
  SetupStep,
} from '#/features/settings/controllers/setup-progress'
import { useMessages } from '#/i18n/context'
import { settingsMessages } from '#/i18n/messages/settings'
import { spScaleApi } from '../data/client/api'
import { ApplyKind } from '#/features/workspaces/domain/workspaces'
import { storyPointKeys } from '#/features/story-points/data/client/query-keys'

/** Zapis całej skali story pointów (limity czasu dla każdej wartości). */
export function useSaveScale() {
  const messages = useMessages({ dictionary: settingsMessages }).storyPoints

  return useApplyMutation({
    kind: ApplyKind.StoryPoints,
    callback: spScaleApi.replace,
    options: {
      invalidate: [storyPointKeys.scale],
      success: messages.saved,
      onSuccess: () => markSetupStep({ step: SetupStep.StoryPoints }),
    },
  })
}
