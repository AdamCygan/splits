export interface FoldTextProps {
  text: string
}

/** Tekst do porównań bez wielkości liter i polskich znaków: „Źródło” → „zrodlo”. */
export const foldText = (props: FoldTextProps) => {
  const { text } = props

  return text
    .toLocaleLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ł/g, 'l')
}

export interface Pad2Props {
  count: number
}

/** Liczba z zerem wiodącym do dwóch cyfr: 5 → „05”. */
export const pad2 = (props: Pad2Props) => {
  const { count } = props

  return String(count).padStart(2, '0')
}
