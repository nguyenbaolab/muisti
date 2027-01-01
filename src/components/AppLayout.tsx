import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { Button } from './Button'
import { ThemeToggle } from './ThemeToggle'

function navClass({ isActive }: { isActive: boolean }): string {
  const base = 'inline-flex min-h-[44px] min-w-[44px] items-center justify-center border-b-2 px-2 no-underline'
  return isActive
    ? `${base} border-[var(--color-accent)] font-medium text-[var(--color-text)] dark:border-[var(--color-accent-dark)] dark:text-[var(--color-text-dark)]`
    : `${base} border-transparent text-[var(--color-text-muted)] hover:text-[var(--color-text)] dark:text-[var(--color-text-muted-dark)] dark:hover:text-[var(--color-text-dark)]`
}

export function AppLayout() {
  const [showAdminLink, setShowAdminLink] = useState(false)

  useEffect(() => {
    let cancelled = false

    async function loadAdminFlag() {
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (!user) {
        if (!cancelled) setShowAdminLink(false)
        return
      }

      const { data, error } = await supabase
        .from('profiles')
        .select('is_admin')
        .eq('id', user.id)
        .maybeSingle()

      if (cancelled) return

      if (error || !data?.is_admin) {
        setShowAdminLink(false)
        return
      }

      setShowAdminLink(true)
    }

    void loadAdminFlag()
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <div className="min-h-svh">
      <header className="border-b border-[var(--color-border)] dark:border-[var(--color-border-dark)]">
        {/* Two rows on a phone (name and account, then the sections), one row from md up. */}
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 px-3 pt-2 sm:px-6 md:py-2">
          <Link
            to="/"
            className="inline-flex min-h-[44px] items-center text-base font-semibold text-[var(--color-text)] no-underline dark:text-[var(--color-text-dark)]"
          >
            Muisti
          </Link>
          <nav aria-label="Mục chính" className="order-last flex w-full justify-between gap-2 text-sm md:order-none md:w-auto md:justify-start">
            <NavLink to="/decks" className={navClass} title="Xem và học các deck của bạn">
              Decks
            </NavLink>
            <NavLink to="/review" className={navClass} title="Ôn các từ đến hạn trong mọi deck">
              Ôn tập
            </NavLink>
            <NavLink to="/log" className={navClass} title="Xem nhật ký học theo ngày">
              Nhật ký
            </NavLink>
            {showAdminLink ? (
              <NavLink to="/admin" className={navClass} title="Quản lý quota và quyền admin">
                Admin
              </NavLink>
            ) : null}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <ThemeToggle />
            <Button variant="secondary" className="px-3" onClick={() => void supabase.auth.signOut()}>
              Đăng xuất
            </Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-3 py-6 sm:px-6 md:py-10">
        <Outlet />
      </main>
    </div>
  )
}
