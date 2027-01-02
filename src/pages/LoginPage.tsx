import { useState, type FormEvent } from 'react'
import { Button } from '../components/Button'
import { Input } from '../components/Input'
import { LanguageToggle } from '../components/LanguageToggle'
import { supabase } from '../lib/supabase'
import { m, useMessage } from '../i18n'

function mapAuthError(message: string): string {
  if (message.includes('Invalid login credentials')) {
    return m().login.badCredentials
  }
  if (message.includes('Email not confirmed')) {
    return m().login.notConfirmed
  }
  const lower = message.toLowerCase()
  if (lower.includes('rate limit') || lower.includes('too many')) {
    return m().login.rateLimited
  }
  return m().login.failed
}

export function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useMessage()
  const [loading, setLoading] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    setLoading(true)

    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email,
        password,
      })

      if (signInError) {
        console.error(signInError)
        setError(() => mapAuthError(signInError.message))
      }
    } catch (caught) {
      console.error(caught)
      setError(() => m().login.failed)
    } finally {
      setLoading(false)
    }
  }

  const t = m().login

  return (
    <main className="relative flex min-h-svh items-center justify-center px-4 sm:px-6">
      <div className="absolute top-3 right-3 sm:top-4 sm:right-6">
        <LanguageToggle />
      </div>
      <div className="w-full max-w-sm text-left">
        <p className="text-sm font-medium text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]">
          Muisti
        </p>
        <h1>{t.title}</h1>
        <p className="mt-1 text-sm text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]">
          {t.tagline}
        </p>

        <form className="mt-8 space-y-4" onSubmit={(e) => void handleSubmit(e)}>
          <Input
            label={t.email}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="email"
            autoFocus
          />
          <Input
            label={t.password}
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoComplete="current-password"
            error={error ?? undefined}
          />
          <Button type="submit" variant="primary" className="w-full" loading={loading}>
            {loading ? t.submitting : t.title}
          </Button>
        </form>
      </div>
    </main>
  )
}
