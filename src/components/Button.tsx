import { forwardRef, type ButtonHTMLAttributes } from 'react'

type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'success'

const baseClasses =
  'inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-base px-4 py-2 text-center text-sm font-medium no-underline transition-colors'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  loading?: boolean
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'bg-[var(--color-accent)] text-white hover:bg-[var(--color-accent-hover)] dark:bg-[var(--color-accent-dark)] dark:text-[var(--color-bg-dark)] dark:hover:bg-[var(--color-accent-dark)] dark:hover:opacity-90',
  secondary:
    'border border-[var(--color-border)] text-[var(--color-text)] hover:bg-[var(--color-surface)] dark:border-[var(--color-border-dark)] dark:text-[var(--color-text-dark)] dark:hover:bg-[var(--color-surface-dark)]',
  danger:
    'bg-[var(--color-danger)] text-white hover:opacity-90 dark:bg-[var(--color-danger-dark)] dark:text-[var(--color-bg-dark)]',
  success:
    'bg-[var(--color-success)] text-white hover:opacity-90 dark:bg-[var(--color-success-dark)] dark:text-[var(--color-bg-dark)]',
}

export const buttonPrimaryClassName = `${baseClasses} ${variantClasses.primary}`

export const buttonSecondaryClassName = `${baseClasses} ${variantClasses.secondary}`

export const buttonSuccessClassName = `${baseClasses} ${variantClasses.success}`

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', className = '', loading = false, disabled, ...props },
  ref,
) {
  return (
    <button
      {...props}
      ref={ref}
      disabled={Boolean(disabled) || loading}
      aria-busy={loading || undefined}
      className={`${baseClasses} disabled:opacity-50 disabled:cursor-not-allowed ${variantClasses[variant]} ${className}`}
    />
  )
})
