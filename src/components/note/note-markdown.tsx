import { useState } from 'react'
import type { ComponentProps, PropsWithChildren } from 'react'
import Markdown from 'react-markdown'
import type { Components, ExtraProps } from 'react-markdown'
import remarkBreaks from 'remark-breaks'
import remarkGfm from 'remark-gfm'
import type { PluggableList, Plugin } from 'unified'
import { cn } from '#/lib/utils'
import { highlightCodeLine } from '#/shared/domain/highlight'
import { toggleTaskAt } from '#/shared/domain/markdown'

interface ProcessorData {
  micromarkExtensions?: Array<unknown>
}

interface ListItemProps extends ComponentProps<'li'>, ExtraProps {
  text: string
  onTaskToggle?: (next: string) => void
}

interface NodePoint {
  offset?: number
}

interface NodePosition {
  start: NodePoint
}

interface PositionedNode extends HastNode {
  position?: NodePosition
}

export interface CheckableNoteProps extends Omit<
  ComponentProps<typeof NoteMarkdown>,
  'onChange'
> {
  onSave?: (next: string) => Promise<unknown>
}

interface PendingNote {
  base: string
  next: string
}

interface HastNode {
  type: string
  value?: string
  tagName?: string
  properties?: Record<string, unknown>
  children?: Array<HastNode>
}

/**
 * Wyłącza konstrukcje, które w starych notatkach (zwykły tekst) łatwo złapać przypadkiem:
 * wcięcie 4 spacjami nie robi bloku kodu, a linia `---` pod tekstem nie robi z niego nagłówka.
 */
const remarkPlainTextSafe: Plugin = function () {
  const data = this.data() as ProcessorData

  ;(data.micromarkExtensions ??= []).push({
    disable: { null: ['codeIndented', 'setextUnderline'] },
  })
}

const plugins: PluggableList = [remarkGfm, remarkBreaks, remarkPlainTextSafe]

const textOf = (node: HastNode | undefined): string => {
  const isText = node?.type === 'text'

  const text = !node
    ? ''
    : isText
      ? (node.value ?? '')
      : (node.children ?? []).map(textOf).join('')

  return text
}

type Level = 1 | 2 | 3 | 4 | 5 | 6

export interface NoteMarkdownProps {
  text: string
  headingLevel?: Level
  onChange?: (next: string) => void
  className?: string
}

export interface HeadingProps {
  depth: number
}

/**
 * Notatka w Markdown: nagłówki, pogrubienie, kursywa, listy, checkboxy, kod, linki.
 * `headingLevel` to poziom, od którego zaczynają się nagłówki notatki (żeby nie łamać
 * struktury strony). Z `onChange` checkboxy da się odhaczać bez otwierania edytora.
 */
export function NoteMarkdown(props: NoteMarkdownProps) {
  const { text, headingLevel = 4, onChange, className } = props

  const heading = (props: HeadingProps) => {
    const { depth } = props

    return (props: PropsWithChildren) => {
      const { children } = props

      // # i ## to ten sam poziom (pasek wstawia ##), ### i dalej schodzą niżej.
      const level = Math.min(6, headingLevel + Math.max(0, depth - 2))
      const Tag = `h${level}` as 'h4'

      const isTopHeading = depth === 1

      const stateClasses = isTopHeading ? 'text-base' : 'text-[0.9375rem]'

      return (
        <Tag
          className={cn(
            'mt-3 mb-1 font-semibold text-ink first:mt-0',
            stateClasses,
          )}
        >
          {children}
        </Tag>
      )
    }
  }

  const components: Components = {
    h1: heading({ depth: 1 }),
    h2: heading({ depth: 2 }),
    h3: heading({ depth: 3 }),
    h4: heading({ depth: 4 }),
    h5: heading({ depth: 5 }),
    h6: heading({ depth: 6 }),
    p: ({ children }) => (
      <p className="my-1.5 first:mt-0 last:mb-0">{children}</p>
    ),
    a: ({ href, children }) => (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="font-medium break-words underline underline-offset-4"
      >
        {children}
      </a>
    ),
    // Obrazy w notatkach pokazujemy jako link (nic nie ładuje się samo z zewnątrz).
    img: ({ src: source, alt: alternative }) => {
      const isSourceString = typeof source === 'string'

      const linkHref = isSourceString ? source : undefined
      const sourceText = isSourceString ? source : ''

      return (
        <a
          href={linkHref}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium break-words underline underline-offset-4"
        >
          {alternative || sourceText}
        </a>
      )
    },
    // Zagnieżdżone listy wcinają się o szerokość znacznika; checkbox stoi w miejscu kropki.
    ul: ({ children }) => (
      <ul className="my-1.5 list-disc space-y-0.5 pl-5 [&_ol]:my-0.5 [&_ul]:my-0.5">
        {children}
      </ul>
    ),
    ol: ({ children, start }) => (
      <ol
        start={start}
        className="my-1.5 list-decimal space-y-0.5 pl-5 [&_ol]:my-0.5 [&_ul]:my-0.5"
      >
        {children}
      </ol>
    ),
    li: (itemProps) => (
      <ListItem {...itemProps} text={text} onTaskToggle={onChange} />
    ),
    // Checkbox rysuje ListItem (z pozycją w tekście, żeby dało się go przełączyć).
    input: ({ type, ...rest }) => {
      const isCheckbox = type === 'checkbox'

      const inputView = isCheckbox ? null : <input type={type} {...rest} />

      return inputView
    },
    blockquote: ({ children }) => (
      <blockquote className="my-1.5 border-l-4 border-line pl-3 text-ink-soft">
        {children}
      </blockquote>
    ),
    code: ({ className: language, children }) => {
      const isCodeBlock =
        language?.startsWith('language-') || String(children).includes('\n')

      const codeView = isCodeBlock ? (
        <code className="font-mono text-[0.8125rem]">
          {highlighted({
            code: String(children),
            language: language?.slice('language-'.length),
          })}
        </code>
      ) : (
        <code className="rounded bg-ink/8 px-1 py-0.5 font-mono text-[0.8125em]">
          {children}
        </code>
      )

      return codeView
    },
    pre: ({ children }) => (
      <pre
        // Długie linie kodu przewijają się w poziomie; region musi być osiągalny z klawiatury.
        tabIndex={0}
        className="code-dark my-2 relative overflow-x-auto rounded-lg bg-[var(--code-block-bg)] px-3.5 py-3 leading-relaxed text-[var(--code-block-ink)] focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        {children}
      </pre>
    ),
    hr: () => <hr className="my-3 border-line" />,
    table: ({ children }) => (
      <div tabIndex={0} className="my-2 relative overflow-x-auto">
        <table className="text-left text-sm">{children}</table>
      </div>
    ),
    th: ({ children }) => (
      <th className="border-b border-line px-2 py-1 font-semibold">
        {children}
      </th>
    ),
    td: ({ children }) => (
      <td className="border-b border-line px-2 py-1">{children}</td>
    ),
  }

  return (
    <div className={cn('text-sm leading-relaxed break-words', className)}>
      <Markdown remarkPlugins={plugins} components={components}>
        {text}
      </Markdown>
    </div>
  )
}

function ListItem(props: ListItemProps) {
  const { node, children, className, text, onTaskToggle } = props

  const tree = node as unknown as PositionedNode
  const isNotTaskItem = !className?.includes('task-list-item')
  if (isNotTaskItem) {
    return <li>{children}</li>
  }

  const box = tree.children?.find((child) => child.tagName === 'input')
  const checked = Boolean(box?.properties?.checked)
  const offset = tree.position?.start.offset
  const label = textOf(tree).trim()
  const hasOnTaskToggleAndHasOffset = onTaskToggle && offset !== undefined

  const toggle = hasOnTaskToggleAndHasOffset
    ? () => {
        const next = toggleTaskAt({ text, offset })
        const hasNextState = next !== null
        if (hasNextState) {
          onTaskToggle(next)
        }
      }
    : undefined

  return (
    <li className="-ml-5 flex list-none items-start gap-2">
      <input
        type="checkbox"
        checked={checked}
        disabled={!toggle}
        onChange={toggle}
        aria-label={label}
        className="mt-[0.2rem] size-4 shrink-0 accent-ink disabled:opacity-100"
      />
      <span className={cn('min-w-0', checked && 'text-ink-soft line-through')}>
        {children}
      </span>
    </li>
  )
}

/**
 * Notatka z odhaczaniem checkboxów w miejscu: zmiana widać od razu, zapis idzie w tle,
 * a gdy się nie uda, wraca poprzedni stan.
 */
export function CheckableNote(props: CheckableNoteProps) {
  const { text, onSave, ...rest } = props

  const [local, setLocal] = useState<PendingNote | null>(null)
  // Lokalna zmiana obowiązuje tylko, dopóki serwer nie odda nowej wersji notatki.
  const hasPendingEdit = local && local.base === text

  const shownText = hasPendingEdit ? local.next : text

  return (
    <NoteMarkdown
      {...rest}
      text={shownText}
      onChange={
        onSave &&
        ((next) => {
          setLocal({ base: text, next })
          onSave(next).catch(() => setLocal(null))
        })
      }
    />
  )
}

interface HighlightedProps {
  code: string
  language?: string
}

/** Blok kodu z kolorowaniem składni (linia po linii, bez końcowej pustej linii). */
function highlighted(props: HighlightedProps) {
  const { code, language = '' } = props

  const lines = code.replace(/\n$/, '').split('\n')

  return lines.map((line, index) => {
    const hasNextLine = index < lines.length - 1

    return (
      <span key={index}>
        {highlightCodeLine({ line, language }).map((part, position) => {
          const partView = part.kind ? (
            <span key={position} className={`tok-${part.kind}`}>
              {part.text}
            </span>
          ) : (
            part.text
          )

          return partView
        })}
        {hasNextLine && '\n'}
      </span>
    )
  })
}
