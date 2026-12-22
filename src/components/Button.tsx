import { forwardRef, type ButtonHTMLAttributes } from 'react'

type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'success'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  loading?: boolean
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'bg-[var(--color-accent)] text-white hover:bg-[var(--color-accent-hover)] dark:bg-[var(--color-accent-dark)]',
  secondary:
    'border border-[var(--color-border)] text-[var(--color-text)] hover:bg-[var(--color-surface)] dark:border-[var(--color-border-dark)] dark:text-[var(--color-text-dark)]',
  danger:
    'bg-[var(--color-danger)] text-white hover:opacity-90 dark:bg-[var(--color-danger-dark)]',
  success:
    'bg-[var(--color-success)] text-white hover:opacity-90 dark:bg-[var(--color-success-dark)]',
}

export const buttonPrimaryClassName = `rounded-base px-4 py-2 text-sm font-medium transition-colors ${variantClasses.primary}`

export const buttonSecondaryClassName = `rounded-base px-4 py-2 text-sm font-medium transition-colors ${variantClasses.secondary}`

export const buttonSuccessClassName = `rounded-base px-4 py-2 text-sm font-medium transition-colors ${variantClasses.success}`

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
      className={`rounded-base px-4 py-2 text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${variantClasses[variant]} ${className}`}
    />
  )
})
