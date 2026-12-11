import { z } from 'zod'
import {
  COPY_KINDS,
  WORKSPACE_NAME_MAX,
  ApplyKind,
  CopyKind,
} from '#/features/workspaces/domain/workspaces'
import { color, trimmed, uuid } from '#/server/http/inputs'
import { ApplyPreference } from '#/shared/domain/apply'

export const workspaceInput = z.object({
  name: trimmed({ min: 1, max: WORKSPACE_NAME_MAX }),
  color,
})

const copyKinds = z.array(z.enum(CopyKind)).max(COPY_KINDS.length)

export const workspaceCreateInput = workspaceInput.extend({
  copyFrom: uuid.nullable().default(null),
  copy: copyKinds.default([]),
})

export const workspaceCopyInput = z.object({ from: uuid, copy: copyKinds })

export const currentInput = z.object({ id: uuid })

export const prefsInput = z.object({
  apply: z.partialRecord(z.enum(ApplyKind), z.enum(ApplyPreference)).optional(),
  askDaily: z.boolean().optional(),
})

/** Opcjonalne pole zmian, które mogą trafić do wszystkich przestrzeni. */
export const applyTo = z
  .enum([ApplyPreference.This, ApplyPreference.All])
  .optional()
