import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { backLinkClassName } from './linkClasses'
import { LanguageToggle } from './LanguageToggle'
import { ThemeToggle } from './ThemeToggle'
import { m } from '../i18n'

type FocusLayoutProps = {
  children: ReactNode
}

export function FocusLayout({ children }: FocusLayoutProps) {
  return (
    <main className="mx-auto w-full max-w-xl px-3 py-8 sm:px-6">
      <div className="flex items-center justify-between">
        <Link to="/" className={backLinkClassName}>
          {m().nav.home}
        </Link>
        <div className="flex items-center gap-2">
          <LanguageToggle />
          <ThemeToggle />
        </div>
      </div>
      <div className="mt-8">{children}</div>
    </main>
  )
}
