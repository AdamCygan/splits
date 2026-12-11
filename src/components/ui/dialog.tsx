import { useEffect, useState } from 'react'
import type { ComponentProps, ReactNode } from 'react'
import {
  AlertDialog as AlertPrimitive,
  Dialog as DialogPrimitive,
} from 'radix-ui'
import { X } from 'lucide-react'
import { cn } from '#/lib/utils'
import { Button } from './button'

/** Szerokość okna dialogowego. */
export enum DialogSize {
  Sm = 'sm',
  Md = 'md',
  Lg = 'lg',
}

/**
 * Okna dialogowe na Radix: pułapka fokusu, Esc zamyka, fokus wraca na przycisk,
 * który otworzył okno, a tytuł i opis są podpięte przez aria-labelledby/-describedby.
 */
export const Dialog = DialogPrimitive.Root

/**
 * Radix oddaje fokus tylko do własnego <Trigger>. Nasze okna otwierają się z dowolnych
 * przycisków (często warunkowo renderowane), więc zapamiętujemy element aktywny w chwili
 * otwarcia i wracamy na niego po zamknięciu. Gdy zniknął (np. usunięty wiersz) — na <main>.
 */
function RestoreFocus() {
  const [opener] = useState(() => {
    const isDocumentUndefined = typeof document === 'undefined'

    const activeElement = isDocumentUndefined
      ? null
      : (document.activeElement as HTMLElement | null)

    return activeElement
  })

  useEffect(
    () => () => {
      setTimeout(() => {
        const target = opener?.isConnected
          ? opener
          : document.getElementById('main')

        target?.focus({ preventScroll: !opener?.isConnected })
      }, 0)
    },
    [opener],
  )

  return null
}

export const DialogTrigger = DialogPrimitive.Trigger
export const DialogClose = DialogPrimitive.Close

const overlay =
  'fixed inset-0 z-50 bg-[rgba(20,22,43,0.45)] data-[state=open]:animate-[fade-in_150ms_ease-out]'
const panel =
  'fixed top-1/2 left-1/2 z-50 flex max-h-[min(90dvh,48rem)] w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-2xl border border-line bg-surface shadow-[0_24px_80px_-20px_rgba(20,22,43,0.45)] outline-none data-[state=open]:animate-[dialog-in_180ms_cubic-bezier(0.2,0.7,0.2,1)]'

interface DialogContentProps extends ComponentProps<
  typeof DialogPrimitive.Content
> {
  title: string
  description?: ReactNode
  closeLabel: string
  size?: DialogSize.Sm | DialogSize.Md | DialogSize.Lg
  footer?: ReactNode
}

export function DialogContent(props: DialogContentProps) {
  const {
    title,
    description,
    closeLabel,
    size = DialogSize.Md,
    footer,
    className,
    children,
    ...rest
  } = props

  const contentAriaDescribedby = description
    ? undefined
    : rest['aria-describedby']
  const isSm = size === DialogSize.Sm
  const isLg = size === DialogSize.Lg

  const smClasses = isSm ? 'max-w-md' : isLg ? 'max-w-3xl' : 'max-w-xl'
  const descriptionView = description ? (
    <DialogPrimitive.Description className="mt-1 text-sm text-ink-soft">
      {description}
    </DialogPrimitive.Description>
  ) : null

  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className={overlay} />
      <DialogPrimitive.Content
        {...rest}
        aria-describedby={contentAriaDescribedby}
        className={cn(panel, smClasses, className)}
      >
        <RestoreFocus />
        <div className="flex items-start justify-between gap-4 border-b border-line px-6 pt-5 pb-4">
          <div className="min-w-0">
            <DialogPrimitive.Title className="type-heading text-2xl">
              {title}
            </DialogPrimitive.Title>
            {descriptionView}
          </div>
          <DialogPrimitive.Close asChild>
            <Button
              variant="ghost"
              size="icon"
              className="-mr-2 shrink-0"
              aria-label={closeLabel}
            >
              <X aria-hidden className="size-5" />
            </Button>
          </DialogPrimitive.Close>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          {children}
        </div>
        {footer && (
          <div className="flex flex-wrap justify-end gap-2 border-t border-line px-6 py-4">
            {footer}
          </div>
        )}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  )
}

interface ConfirmProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: ReactNode
  confirmLabel: string
  cancelLabel: string
  onConfirm: () => void
  destructive?: boolean
  busy?: boolean
  /** Potwierdzenie niedostępne (np. dopóki nie wpiszesz nazwy). */
  disabled?: boolean
  children?: ReactNode
}

/** Potwierdzenie akcji nieodwracalnej. Domyślny fokus na "Anuluj" — bezpieczniej dla klawiatury. */
export function ConfirmDialog(props: ConfirmProps) {
  const {
    open,
    onOpenChange,
    title,
    description,
    confirmLabel,
    cancelLabel,
    onConfirm,
    destructive,
    busy,
    disabled,
    children,
  } = props

  const buttonVariant = destructive ? 'destructive' : 'default'

  return (
    <AlertPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <AlertPrimitive.Portal>
        <AlertPrimitive.Overlay className={overlay} />
        <AlertPrimitive.Content className={cn(panel, 'max-w-md p-6')}>
          <RestoreFocus />
          <AlertPrimitive.Title className="type-heading text-2xl">
            {title}
          </AlertPrimitive.Title>
          <AlertPrimitive.Description className="mt-2 text-ink-soft">
            {description}
          </AlertPrimitive.Description>
          {children}
          <div className="mt-6 flex flex-wrap justify-end gap-2">
            <AlertPrimitive.Cancel asChild>
              <Button variant="outline">{cancelLabel}</Button>
            </AlertPrimitive.Cancel>
            <Button
              variant={buttonVariant}
              disabled={busy || disabled}
              aria-busy={busy}
              onClick={(event) => {
                event.preventDefault()
                onConfirm()
              }}
            >
              {confirmLabel}
            </Button>
          </div>
        </AlertPrimitive.Content>
      </AlertPrimitive.Portal>
    </AlertPrimitive.Root>
  )
}
