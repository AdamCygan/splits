import type * as React from 'react'

import { cn } from '#/lib/utils'

function Card(props: React.ComponentProps<'div'>) {
  const { className, ...rest } = props

  return (
    <div
      data-slot="card"
      className={cn(
        'flex flex-col gap-6 rounded-xl border bg-card py-6 text-card-foreground shadow-sm',
        className,
      )}
      {...rest}
    />
  )
}

function CardHeader(props: React.ComponentProps<'div'>) {
  const { className, ...rest } = props

  return (
    <div
      data-slot="card-header"
      className={cn('grid auto-rows-min items-start gap-1.5 px-6', className)}
      {...rest}
    />
  )
}

function CardTitle(props: React.ComponentProps<'div'>) {
  const { className, ...rest } = props

  return (
    <div
      data-slot="card-title"
      className={cn('leading-none font-semibold', className)}
      {...rest}
    />
  )
}

function CardDescription(props: React.ComponentProps<'div'>) {
  const { className, ...rest } = props

  return (
    <div
      data-slot="card-description"
      className={cn('text-sm text-muted-foreground', className)}
      {...rest}
    />
  )
}

function CardContent(props: React.ComponentProps<'div'>) {
  const { className, ...rest } = props

  return (
    <div data-slot="card-content" className={cn('px-6', className)} {...rest} />
  )
}

export { Card, CardHeader, CardTitle, CardDescription, CardContent }
