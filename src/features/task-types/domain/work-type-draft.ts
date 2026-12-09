import type { TaskTypeInput } from '#/features/task-types/data/dto'

export interface BlankTypeProps {
  titleLabel: string
}

export const blankType = ({ titleLabel }: BlankTypeProps): TaskTypeInput => ({
  name: '',
  color: '#8B5CF6',
  titleLabel,
  defaultTitle: '',
  linkRequirement: 'optional',
  linkLabel: 'Link',
  descriptionRequirement: 'optional',
  storyPointsRequirement: 'optional',
  defaultStoryPoints: null,
  defaultTimeInput: 'duration',
  countsAsFocusWork: true,
})
