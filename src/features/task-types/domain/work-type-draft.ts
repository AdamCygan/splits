import type { TaskTypeInput } from '#/features/task-types/data/dto'
import { TimeInputMode } from '#/features/settings/data/dto'
import { FieldRequirement } from '#/features/task-types/domain/work-types'

export interface BlankTypeProps {
  titleLabel: string
}

export const blankType = (props: BlankTypeProps): TaskTypeInput => {
  const { titleLabel } = props

  return {
    name: '',
    color: '#8B5CF6',
    titleLabel,
    defaultTitle: '',
    linkRequirement: FieldRequirement.Optional,
    linkLabel: 'Link',
    descriptionRequirement: FieldRequirement.Optional,
    storyPointsRequirement: FieldRequirement.Optional,
    defaultStoryPoints: null,
    defaultTimeInput: TimeInputMode.Duration,
    countsAsFocusWork: true,
  }
}
