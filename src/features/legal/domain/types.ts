export interface UnorderedListBlock {
  ul: Array<string>
}

export interface OrderedListBlock {
  ol: Array<string>
}

export interface LegalTable {
  head: Array<string>
  rows: Array<Array<string>>
}

export interface TableBlock {
  table: LegalTable
}

/** Blok treści dokumentu prawnego. {nazwa} w tekście = wartość z config/legal.ts. */
export type LegalBlock =
  string | UnorderedListBlock | OrderedListBlock | TableBlock

export interface LegalSection {
  id: string
  heading: string
  blocks: Array<LegalBlock>
}

export interface LegalDoc {
  title: string
  /** Krótki opis do meta description i nagłówka strony. */
  summary: string
  /** Data ostatniej aktualizacji, gdy dokument żyje własnym rytmem (np. deklaracja dostępności). */
  updated?: string
  sections: Array<LegalSection>
}

export enum LegalDocId {
  Terms = 'terms',
  Privacy = 'privacy',
  Cookies = 'cookies',
  Accessibility = 'accessibility',
}
