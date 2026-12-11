/** Kształty odpowiedzi API wspólne dla wielu plików testów. */
export interface TaskTypeBody {
  id: string
  kind: string
  storyPointsRequirement: string
}

export interface CodeBody {
  code: string
}

export interface IdKindBody {
  id: string
  kind: string
}

export interface IdBody {
  id: string
}

export interface TitleBody {
  title: string
}

export interface PlanBody {
  plan: string
}

export interface EmailBody {
  email: string
}

export interface IdEmailBody {
  id: string
  email: string
}

export interface ActionLogItem {
  action: string
}

export interface ActionLogBody {
  items: Array<ActionLogItem>
}

export interface WorkDateBody {
  workDate: string
}

/** Odpowiedź 4xx z kodem błędu i błędami pól. */
export interface ProblemBody {
  code: string
  errors?: Record<string, unknown>
}
