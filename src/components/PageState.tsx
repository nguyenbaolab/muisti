import type { ReactNode } from 'react'
import { m } from '../i18n'

const muted = 'text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]'

/** Waiting for data. The bars hold some height so the page does not jump as much. */
export function LoadingState({ label = m().common.loading }: { label?: string }) {
  const bar = 'h-4 rounded-base bg-[var(--color-border)] dark:bg-[var(--color-border-dark)]'
  return (
    <div role="status" className="min-h-40">
      <p className={muted}>{label}</p>
      <div aria-hidden="true" className="mt-4 animate-pulse space-y-3">
        <div className={`${bar} w-2/3`} />
        <div className={`${bar} w-full`} />
        <div className={`${bar} w-1/2`} />
      </div>
    </div>
  )
}

/** Nothing to show yet: say so, and offer the next step as `children`. */
export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="py-6">
      <p className="font-medium">{title}</p>
      {children ? <div className={`mt-2 text-sm ${muted}`}>{children}</div> : null}
    </div>
  )
}

/** A failed load, with a way out as `children`. */
export function ErrorState({ message, children }: { message: string; children?: ReactNode }) {
  return (
    <div className="py-2">
      <p role="alert" className="break-words text-[var(--color-danger)] dark:text-[var(--color-danger-dark)]">
        {message}
      </p>
      {children ? <div className="mt-3 flex flex-wrap items-center gap-3">{children}</div> : null}
    </div>
  )
}
