export interface LinkHostProps {
  link: string
}

/** Host adresu do krótkiego podpisu linku („jira.example.com”); „Link”, gdy adres jest zły. */
export function linkHost({ link }: LinkHostProps) {
  try {
    return new URL(link).hostname
  } catch {
    return 'Link'
  }
}

export interface LinkLabelProps {
  link: string
  taskKey: string | null | undefined
}

/** Podpis linku zadania: numer ticketu (PAY-142, !477), a bez niego host. */
export const linkLabel = ({ link, taskKey }: LinkLabelProps) =>
  taskKey ?? linkHost({ link })
