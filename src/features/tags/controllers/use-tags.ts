import { useApplyMutation } from '#/features/workspaces/controllers/use-apply-mutation'
import { useMessages } from '#/i18n/context'
import { appMessages } from '#/i18n/messages/app'
import { settingsMessages } from '#/i18n/messages/settings'
import { keys } from '#/shared/data/query-keys'
import { tagsApi } from '../data/api'
import type { Tag, TagInput } from '../data/dto'
import { ApplyKind } from '#/features/workspaces/domain/workspaces'

export interface TagActionsOptions {
  onCreated: () => void
  onRemoved: () => void
}

/** Dodawanie i usuwanie tagów. */
export function useTagActions(props: TagActionsOptions) {
  const { onCreated, onRemoved } = props

  const messages = useMessages({ dictionary: settingsMessages }).projects
  const create = useApplyMutation({
    kind: ApplyKind.Tags,
    callback: (input: TagInput, apply) => tagsApi.create(input, apply),
    options: {
      invalidate: [keys.tags],
      success: messages.tagCreated,
      onSuccess: onCreated,
    },
  })
  const remove = useApplyMutation({
    kind: ApplyKind.Tags,
    callback: (id: string, apply) => tagsApi.remove(id, apply),
    options: {
      invalidate: [keys.tags],
      success: messages.tagDeleted,
      onSuccess: onRemoved,
    },
  })

  return { create, remove }
}

export interface SaveTagOptions {
  tag: Tag
  onSaved: () => void
}

/** Zmiana nazwy albo koloru tagu. */
export function useSaveTag(props: SaveTagOptions) {
  const { tag, onSaved } = props

  const app = useMessages({ dictionary: appMessages })

  return useApplyMutation({
    kind: ApplyKind.Tags,
    callback: (input: TagInput, apply) => tagsApi.update(tag.id, input, apply),
    options: {
      invalidate: [keys.tags],
      success: app.status.saved,
      onSuccess: onSaved,
    },
  })
}
