import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Button,
  buttonPrimaryClassName,
  buttonSecondaryClassName,
} from '../components/Button'
import { cardClassName } from '../components/Card'
import { LearningProgressSection } from '../components/LearningProgressSection'
import { EmptyState, ErrorState, LoadingState } from '../components/PageState'
import { supabase } from '../lib/supabase'
import { todayLocalIsoDate } from '../lib/srs'
import { isGraduated } from '../lib/wordLevels'
import { formatNumber, m, useMessage } from '../i18n'

const LOW_WORK_THRESHOLD = 10
const PROGRESS_PAGE_SIZE = 1000

type OwnedDeckRow = {
  id: string
  name: string
  created_at: string
  vocab_items: { count: number }[] | null
}

type ProgressRow = {
  interval_days: number
  due_date: string
}

type ProgressJoinRow = {
  id: string
  vocab_item_id: string
  vocab_items: { deck_id: string } | { deck_id: string }[] | null
}

type AccountSummary = {
  totalDecks: number
  totalWords: number
  enrolledCount: number
  notEnrolledCount: number
  graduatedCount: number
  activeCount: number
  dueTodayCount: number
}

type HomeTask = {
  deckId: string
  name: string
  createdAt: string
  dueCount: number
  done: boolean
}

type HomeSuggestion = {
  to: string
  title: () => string
}

function vocabCount(deck: OwnedDeckRow): number {
  return deck.vocab_items?.[0]?.count ?? 0
}

function localMidnightIso(): string {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).toISOString()
}

function deckIdFromJoin(row: ProgressJoinRow): string | null {
  const vocab = Array.isArray(row.vocab_items) ? row.vocab_items[0] : row.vocab_items
  return vocab?.deck_id ?? null
}

async function fetchAllProgressPages(options: {
  userId: string
  dueDateLte?: string
  lastReviewedAtGte?: string
}): Promise<{ data: ProgressJoinRow[]; error: { message: string } | null }> {
  const all: ProgressJoinRow[] = []
  let from = 0

  for (;;) {
    let query = supabase
      .from('user_vocab_progress')
      .select('id, vocab_item_id, vocab_items!inner(deck_id)')
      .eq('user_id', options.userId)

    if (options.dueDateLte !== undefined) {
      query = query.lte('due_date', options.dueDateLte)
    }
    if (options.lastReviewedAtGte !== undefined) {
      query = query.gte('last_reviewed_at', options.lastReviewedAtGte)
    }

    const { data, error } = await query.order('id').range(from, from + 999)

    if (error) {
      return { data: all, error }
    }

    const page = (data ?? []) as ProgressJoinRow[]
    all.push(...page)
    if (page.length < PROGRESS_PAGE_SIZE) {
      return { data: all, error: null }
    }
    from += PROGRESS_PAGE_SIZE
  }
}

function countByOwnedDeck(rows: ProgressJoinRow[], ownedIds: Set<string>): Map<string, number> {
  const counts = new Map<string, number>()
  for (const row of rows) {
    const deckId = deckIdFromJoin(row)
    if (!deckId || !ownedIds.has(deckId)) continue
    counts.set(deckId, (counts.get(deckId) ?? 0) + 1)
  }
  return counts
}

function buildTasks(
  ownedDecks: OwnedDeckRow[],
  dueByDeck: Map<string, number>,
  reviewedByDeck: Map<string, number>,
): HomeTask[] {
  const tasks: HomeTask[] = []
  for (const deck of ownedDecks) {
    const dueCount = dueByDeck.get(deck.id) ?? 0
    const reviewedToday = (reviewedByDeck.get(deck.id) ?? 0) > 0
    if (dueCount > 0) {
      tasks.push({
        deckId: deck.id,
        name: deck.name,
        createdAt: deck.created_at,
        dueCount,
        done: false,
      })
    } else if (reviewedToday) {
      tasks.push({
        deckId: deck.id,
        name: deck.name,
        createdAt: deck.created_at,
        dueCount: 0,
        done: true,
      })
    }
  }

  const unchecked = tasks
    .filter((task) => !task.done)
    .sort((a, b) => {
      if (b.dueCount !== a.dueCount) return b.dueCount - a.dueCount
      return a.createdAt.localeCompare(b.createdAt)
    })
  const done = tasks.filter((task) => task.done)
  return [...unchecked, ...done]
}

function CheckIndicator({ done }: { done: boolean }) {
  return (
    <span
      role="img"
      aria-label={done ? m().home.done : m().home.notDone}
      className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center"
    >
      {done ? (
        <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
          <circle
            cx="10"
            cy="10"
            r="9"
            className="fill-[var(--color-success)] dark:fill-[var(--color-success-dark)]"
          />
          <path
            d="M6.2 10.2 8.8 12.8 13.8 7.4"
            fill="none"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="stroke-[var(--color-bg)] dark:stroke-[var(--color-bg-dark)]"
          />
        </svg>
      ) : (
        <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
          <circle
            cx="10"
            cy="10"
            r="8"
            fill="none"
            strokeWidth="1.5"
            className="stroke-[var(--color-text-muted)] dark:stroke-[var(--color-text-muted-dark)]"
          />
        </svg>
      )}
    </span>
  )
}

/** A pending deck goes straight to its review session; a finished one opens the deck. */
function TaskRow({ task, primary }: { task: HomeTask; primary: boolean }) {
  return (
    <li className="border-b border-[var(--color-border)] last:border-b-0 dark:border-[var(--color-border-dark)]">
      <Link
        to={task.done ? `/decks/${task.deckId}` : `/review/${task.deckId}`}
        className="flex items-center gap-3 py-3 no-underline hover:bg-[var(--color-bg)] dark:hover:bg-[var(--color-bg-dark)]"
      >
        <CheckIndicator done={task.done} />
        <span className="min-w-0 flex-1">
          <span
            className={
              task.done
                ? 'block wrap-anywhere font-medium text-[var(--color-text-muted)] line-through dark:text-[var(--color-text-muted-dark)]'
                : 'block wrap-anywhere font-medium text-[var(--color-text)] dark:text-[var(--color-text-dark)]'
            }
          >
            {task.name}
          </span>
          <span className="mt-0.5 block text-sm text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]">
            {task.done ? m().home.doneToday : m().home.due(task.dueCount)}
          </span>
        </span>
        {task.done ? null : (
          <span className={`shrink-0 ${primary ? buttonPrimaryClassName : buttonSecondaryClassName}`}>
            {m().home.study}
          </span>
        )}
      </Link>
    </li>
  )
}

function SuggestionRow({ suggestion }: { suggestion: HomeSuggestion }) {
  return (
    <Link
      to={suggestion.to}
      className="flex min-h-[44px] items-center justify-between gap-3 py-3 text-sm text-[var(--color-text-muted)] no-underline hover:bg-[var(--color-surface)] dark:text-[var(--color-text-muted-dark)] dark:hover:bg-[var(--color-surface-dark)]"
    >
      <span className="min-w-0 wrap-anywhere">{suggestion.title()}</span>
      <span aria-hidden="true" className="shrink-0 text-base leading-none">
        ›
      </span>
    </Link>
  )
}

export function HomePage() {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useMessage()
  const [summary, setSummary] = useState<AccountSummary | null>(null)
  const [tasks, setTasks] = useState<HomeTask[]>([])
  const [suggestion, setSuggestion] = useState<HomeSuggestion | null>(null)

  useEffect(() => {
    let cancelled = false

    async function loadSummary() {
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (!user) {
        if (!cancelled) {
          setError(() => m().common.noSession)
          setSummary(null)
          setTasks([])
          setSuggestion(null)
          setLoading(false)
        }
        return
      }

      const today = todayLocalIsoDate()
      const reviewedSince = localMidnightIso()

      const [decksResult, progressResult, dueResult, reviewedResult] = await Promise.all([
        supabase
          .from('decks')
          .select('id, name, created_at, vocab_items(count)')
          .eq('owner_id', user.id)
          .order('created_at', { ascending: true }),
        supabase.from('user_vocab_progress').select('interval_days, due_date').eq('user_id', user.id),
        fetchAllProgressPages({ userId: user.id, dueDateLte: today }),
        fetchAllProgressPages({ userId: user.id, lastReviewedAtGte: reviewedSince }),
      ])

      if (cancelled) return

      if (decksResult.error || progressResult.error || dueResult.error || reviewedResult.error) {
        const serverMessage =
          decksResult.error?.message ??
          progressResult.error?.message ??
          dueResult.error?.message ??
          reviewedResult.error?.message
        setError(() => serverMessage ?? m().common.loadFailed)
        setSummary(null)
        setTasks([])
        setSuggestion(null)
        setLoading(false)
        return
      }

      const ownedDecks = (decksResult.data ?? []) as OwnedDeckRow[]
      const progressRows = (progressResult.data ?? []) as ProgressRow[]
      const ownedIds = new Set(ownedDecks.map((deck) => deck.id))
      const dueByDeck = countByOwnedDeck(dueResult.data, ownedIds)
      const reviewedByDeck = countByOwnedDeck(reviewedResult.data, ownedIds)
      const nextTasks = buildTasks(ownedDecks, dueByDeck, reviewedByDeck)
      const totalDueRemaining = ownedDecks.reduce(
        (sum, deck) => sum + (dueByDeck.get(deck.id) ?? 0),
        0,
      )

      const totalDecks = ownedDecks.length
      const totalWords = ownedDecks.reduce((sum, deck) => sum + vocabCount(deck), 0)
      const enrolledCount = progressRows.length
      const notEnrolledCount = totalWords - enrolledCount
      const graduatedCount = progressRows.filter((p) => isGraduated(p.interval_days)).length
      const activeCount = progressRows.filter((p) => !isGraduated(p.interval_days)).length
      const dueTodayCount = progressRows.filter((p) => p.due_date <= today).length

      let nextSuggestion: HomeSuggestion | null = null
      if (totalDueRemaining <= LOW_WORK_THRESHOLD) {
        const started = await fetchAllProgressPages({ userId: user.id })
        if (cancelled) return
        if (started.error) {
          const serverMessage = started.error.message
          setError(() => serverMessage)
          setSummary(null)
          setTasks([])
          setSuggestion(null)
          setLoading(false)
          return
        }
        const startedDecks = countByOwnedDeck(started.data, ownedIds)
        const startDeck = ownedDecks.find(
          (deck) => vocabCount(deck) > 0 && !startedDecks.has(deck.id),
        )

        nextSuggestion = startDeck
          ? { to: `/review/${startDeck.id}`, title: () => m().home.startDeck(startDeck.name) }
          : { to: '/decks?tab=public', title: () => m().home.findPublic }
      }

      if (cancelled) return

      setError(null)
      setSummary({
        totalDecks,
        totalWords,
        enrolledCount,
        notEnrolledCount,
        graduatedCount,
        activeCount,
        dueTodayCount,
      })
      setTasks(nextTasks)
      setSuggestion(nextSuggestion)
      setLoading(false)
    }

    void loadSummary()
    return () => {
      cancelled = true
    }
  }, [setError])

  const t = m().home

  if (!loading && error) {
    return (
      <ErrorState message={error}>
        <Button type="button" variant="secondary" onClick={() => window.location.reload()}>
          {m().common.retry}
        </Button>
      </ErrorState>
    )
  }

  if (!loading && (!summary || summary.totalDecks === 0)) {
    return (
      <EmptyState title={t.noDecks}>
        <p>
          {t.firstDeck}
        </p>
        <Link to="/decks/new" className={`${buttonPrimaryClassName} mt-4`}>
          {m().common.createDeck}
        </Link>
      </EmptyState>
    )
  }

  const stats: { label: string; value: number; success?: boolean }[] = summary
    ? [
        { label: m().stats.totalDecks, value: summary.totalDecks },
        { label: m().stats.totalWords, value: summary.totalWords },
        { label: m().stats.started, value: summary.enrolledCount },
        { label: m().stats.notStarted, value: summary.notEnrolledCount },
        { label: m().stats.mastered, value: summary.graduatedCount, success: true },
        { label: m().stats.learning, value: summary.activeCount },
      ]
    : []
  const firstPending = tasks.find((task) => !task.done)?.deckId

  // The progress block keeps its place from the first paint, so it loads with the summary
  // and nothing jumps when the summary arrives.
  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] lg:items-start">
      <div className="min-w-0">
        {!summary ? (
          <LoadingState />
        ) : (
          <>
            <section className={cardClassName}>
              <h2 className="mb-1">{t.today}</h2>
              {tasks.length === 0 ? (
                <p className="mt-2 text-sm text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]">
                  {t.nothingDue}
                </p>
              ) : (
                <ul className="mt-2 list-none p-0">
                  {tasks.map((task) => (
                    <TaskRow key={task.deckId} task={task} primary={task.deckId === firstPending} />
                  ))}
                </ul>
              )}
              {suggestion ? (
                <div
                  className={
                    tasks.length > 0
                      ? 'mt-2 border-t border-[var(--color-border)] pt-3 dark:border-[var(--color-border-dark)]'
                      : 'mt-3'
                  }
                >
                  <h3 className="text-sm font-medium text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]">
                    {t.suggestion}
                  </h3>
                  <SuggestionRow suggestion={suggestion} />
                </div>
              ) : null}
            </section>

            <details className="mt-4">
              <summary className="cursor-pointer text-sm text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]">
                {t.totals(summary.totalWords, summary.graduatedCount)}
              </summary>
              <div className="mt-2 grid grid-cols-3 gap-x-4 gap-y-4">
                {stats.map((stat) => (
                  <div key={stat.label}>
                    <p className="text-xs text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]">
                      {stat.label}
                    </p>
                    <p
                      className={
                        stat.success
                          ? 'mt-1 text-xl text-[var(--color-success)] dark:text-[var(--color-success-dark)]'
                          : 'mt-1 text-xl text-[var(--color-text)] dark:text-[var(--color-text-dark)]'
                      }
                    >
                      {formatNumber(stat.value)}
                    </p>
                  </div>
                ))}
              </div>
            </details>
          </>
        )}
      </div>

      <LearningProgressSection />
    </div>
  )
}
