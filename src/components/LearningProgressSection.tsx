import { useEffect, useState } from 'react'
import { helsinkiIsoDate } from '../lib/helsinkiDate'
import { loadLearningProgress, type LearningProgress } from '../lib/learningProgressData'
import { supabase } from '../lib/supabase'
import { LearningProgressView } from './LearningProgressView'
import { m } from '../i18n'

type State =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; progress: LearningProgress }

/** Home page block. Loads on its own, so a failure here leaves the rest of the page working. */
export function LearningProgressSection() {
  const [state, setState] = useState<State>({ status: 'loading' })

  useEffect(() => {
    let cancelled = false

    async function load() {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser()
        if (!user) throw new Error('Not signed in')
        const progress = await loadLearningProgress(supabase, user.id, helsinkiIsoDate())
        if (!cancelled) setState({ status: 'ready', progress })
      } catch (err) {
        console.error('learning progress: load failed', err)
        if (!cancelled) setState({ status: 'error' })
      }
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <section aria-labelledby="learning-progress-heading" className="min-w-0">
      <h2 id="learning-progress-heading">{m().progress.title}</h2>
      {state.status === 'loading' ? (
        // Holds roughly the height of the figures and chart, so they do not push the page.
        <p
          role="status"
          className="mt-2 min-h-96 text-sm text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]"
        >
          {m().progress.loading}
        </p>
      ) : state.status === 'error' ? (
        <p role="alert" className="mt-2 text-sm text-[var(--color-danger)] dark:text-[var(--color-danger-dark)]">
          {m().progress.loadFailed}
        </p>
      ) : (
        <LearningProgressView progress={state.progress} />
      )}
    </section>
  )
}
