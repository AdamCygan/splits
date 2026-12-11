import { accessibilityDoc } from './accessibility'
import { cookiesDoc } from './cookies'
import { privacyDoc } from './privacy'
import { termsDoc } from './terms'
import { LegalDocId } from './types'
import { LEGAL_PLACEHOLDERS } from '#/config/legal'

export const legalDocs = {
  terms: termsDoc,
  privacy: privacyDoc,
  cookies: cookiesDoc,
  accessibility: accessibilityDoc,
} as const

export const legalPaths: Record<
  LegalDocId,
  '/terms' | '/privacy' | '/cookies' | '/accessibility'
> = {
  [LegalDocId.Terms]: '/terms',
  [LegalDocId.Privacy]: '/privacy',
  [LegalDocId.Cookies]: '/cookies',
  [LegalDocId.Accessibility]: '/accessibility',
}

export interface FillLegalProps {
  text: string
  date: string
}

/** {pole} → wartość z config/legal.ts; {date} = data wejścia w życie w języku strony. */
export function fillLegal(props: FillLegalProps) {
  const { text, date } = props

  return text.replace(/\{(\w+)\}/g, (match, key: string) => {
    const isDate = key === 'date'

    const matchText = isDate
      ? date
      : ((LEGAL_PLACEHOLDERS as Record<string, string>)[key] ?? match)

    return matchText
  })
}
