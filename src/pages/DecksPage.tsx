import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { buttonPrimaryClassName, buttonSuccessClassName } from '../components/Button'
import { cardClassName } from '../components/Card'
import { DailyNewWordsControl } from '../components/DailyNewWordsControl'
import { OwnedDeckPoolSizeControl } from '../components/OwnedDeckPoolSizeControl'
import { LoadingState } from '../components/PageState'
import { TabPanel, Tabs } from '../components/Tabs'
import { deckStartReviewPoolHint } from '../lib/deckLimits'
import {
  DEFAULT_DAILY_NEW_WORDS,
  loadDailyNewWords,
  type DailyNewWords,
} from '../lib/dailyNewWords'
import { languageLabel, sharerNameFromEmail, visibilityLabel } from '../lib/deckLabels'
import { supabase } from '../lib/supabase'
import type { Deck, Profile } from '../types/database'
import { NEW_WORDS_PER_DAY_DEFAULT } from '../lib/newWords'
import { m, useMessage } from '../i18n'

type DeckListRow = Deck & {
  vocab_items: { count: number }[] | null
}

type DeckTab = 'mine' | 'public'

/** Passed by the pages that send someone here after changing a deck. */
export type DecksLocationState = {
  created?: string
  updated?: string
  cloned?: string
  /** The new deck's number of new words per day could not be saved. */
  newWordsNotSaved?: boolean
  warningDeckId?: string
}

function vocabCount(deck: DeckListRow): number {
  return deck.vocab_items?.[0]?.count ?? 0
}

function isOwned(deck: DeckListRow, userId: string | null): boolean {
  return userId !== null && deck.owner_id === userId
}

export function DecksPage() {
  const location = useLocation()
  // The state names what happened, not the sentence, so the banner follows a language switch.
  const {
    created,
    updated,
    cloned,
    newWordsNotSaved,
    warningDeckId,
  } = (location.state as DecksLocationState | null) ?? {}
  const successMessage =
    created !== undefined
      ? m().decks.created(created)
      : updated !== undefined
        ? m().decks.updated(updated)
        : cloned !== undefined
          ? m().decks.cloned(cloned)
          : null
  const warningMessage =
    created !== undefined && newWordsNotSaved
      ? m().decks.createdWithoutNewWords(created, NEW_WORDS_PER_DAY_DEFAULT)
      : null

  const [userId, setUserId] = useState<string | null>(null)
  const [decks, setDecks] = useState<DeckListRow[]>([])
  const [emailByOwnerId, setEmailByOwnerId] = useState<Map<string, string>>(new Map())
  // Null when they cannot be read: no control is better than one showing a wrong number.
  const [dailyNewWords, setDailyNewWords] = useState<Map<string, DailyNewWords> | null>(null)
  const [dailyNewWordsFailed, setDailyNewWordsFailed] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useMessage()
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<DeckTab>(() => {
    const tab = new URLSearchParams(location.search).get('tab')
    return tab === 'public' ? 'public' : 'mine'
  })

  useEffect(() => {
    let cancelled = false

    async function loadDecks() {
      setLoading(true)
      setError(null)

      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (!user) {
        if (!cancelled) {
          setError(() => m().common.noSession)
          setUserId(null)
          setDecks([])
          setEmailByOwnerId(new Map())
          setLoading(false)
        }
        return
      }

      if (cancelled) return
      setUserId(user.id)

      // Two queries: decks.owner_id FKs auth.users, not profiles — PostgREST cannot embed profiles(email).
      const [{ data, error: fetchError }, daily] = await Promise.all([
        supabase
          .from('decks')
          .select('*, vocab_items(count)')
          .order('created_at', { ascending: false }),
        loadDailyNewWords(supabase),
      ])

      if (cancelled) return

      if (fetchError) {
        setError(() => fetchError.message)
        setDecks([])
        setEmailByOwnerId(new Map())
        setLoading(false)
        return
      }

      const deckRows = (data ?? []) as DeckListRow[]
      const ownerIds = [...new Set(deckRows.map((d) => d.owner_id))]

      let emailMap = new Map<string, string>()
      if (ownerIds.length > 0) {
        const { data: profilesData, error: profilesError } = await supabase
          .from('profiles')
          .select('id, email')
          .in('id', ownerIds)

        if (profilesError) {
          console.error(profilesError)
        } else {
          emailMap = new Map(((profilesData ?? []) as Profile[]).map((p) => [p.id, p.email]))
        }
      }

      if (cancelled) return

      if (daily.error) console.error('DecksPage: daily new words', daily.error)
      setDailyNewWords(daily.error ? null : daily.limits)
      setDailyNewWordsFailed(daily.error !== null)
      setDecks(deckRows)
      setEmailByOwnerId(emailMap)
      setLoading(false)
    }

    void loadDecks()
    return () => {
      cancelled = true
    }
  }, [setError])

  async function handleDelete(deck: DeckListRow) {
    const ok = window.confirm(m().decks.confirmDelete)
    if (!ok) return

    setDeletingId(deck.id)
    setError(null)

    const { error: deleteError } = await supabase.from('decks').delete().eq('id', deck.id)
    setDeletingId(null)

    if (deleteError) {
      setError(() => deleteError.message)
      return
    }

    setDecks((prev) => prev.filter((row) => row.id !== deck.id))
  }

  const visibleDecks = decks.filter((deck) => {
    const owned = isOwned(deck, userId)
    return activeTab === 'mine' ? owned : !owned
  })

  // The warning is about a new deck with no saved number. It stays in the history entry, so it is
  // hidden once that deck has one, including after a reload.
  const showWarning =
    warningMessage && !loading && !(warningDeckId && dailyNewWords?.has(warningDeckId))

  const mineCount = decks.filter((deck) => isOwned(deck, userId)).length
  const publicCount = decks.filter((deck) => !isOwned(deck, userId)).length

  const textActionBase =
    'inline-flex min-h-[44px] min-w-[44px] items-center justify-center px-2 text-sm text-[var(--color-text-muted)] no-underline dark:text-[var(--color-text-muted-dark)]'
  const textActionClass = `${textActionBase} hover:text-[var(--color-text)] dark:hover:text-[var(--color-text-dark)]`
  const deleteActionClass = `${textActionBase} hover:text-[var(--color-danger)] disabled:cursor-not-allowed disabled:opacity-50 dark:hover:text-[var(--color-danger-dark)]`

  const t = m().decks

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="mb-0">Decks</h1>
        <div className="flex flex-wrap items-center gap-2">
          <Link to="/practice-file" className={`${buttonSuccessClassName} no-underline`}>
            {t.filePractice}
          </Link>
          <Link to="/decks/new" className={`${buttonPrimaryClassName} no-underline`}>
            {m().common.createDeck}
          </Link>
        </div>
      </div>
      <details className="mt-2 text-sm text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]">
        <summary>{t.howTitle}</summary>
        <p className="mt-1">
          {t.howDaily}
        </p>
        <p className="mt-2">
          {t.howFile}
        </p>
        <p className="mt-2 break-words">{deckStartReviewPoolHint()}</p>
      </details>

      <Tabs
        idPrefix="decks"
        ariaLabel={t.tabsLabel}
        value={activeTab}
        onChange={setActiveTab}
        className="mt-6"
        tabs={[
          { id: 'mine', label: t.mine, count: loading ? undefined : mineCount },
          { id: 'public', label: t.public, count: loading ? undefined : publicCount },
        ]}
      />

      {successMessage ? (
        <p
          role="status"
          className="mt-4 text-sm text-[var(--color-success)] dark:text-[var(--color-success-dark)]"
        >
          {successMessage}
        </p>
      ) : null}
      {showWarning ? (
        <p role="alert" className="mt-2 text-sm text-[var(--color-danger)] dark:text-[var(--color-danger-dark)]">
          {warningMessage}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="mt-4 text-sm text-[var(--color-danger)] dark:text-[var(--color-danger-dark)]">
          {error}
        </p>
      ) : null}
      {dailyNewWordsFailed ? (
        <p role="alert" className="mt-4 text-sm text-[var(--color-danger)] dark:text-[var(--color-danger-dark)]">
          {t.newWordsLoadFailed}
        </p>
      ) : null}

      <TabPanel idPrefix="decks" labelledBy={activeTab} className="mt-6">
        {loading ? (
          <LoadingState />
        ) : (
          <>
            {activeTab === 'public' ? (
              <p className="text-sm text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]">
                {t.publicNote}
              </p>
            ) : null}
            {visibleDecks.length === 0 ? (
          <p
            className="mt-2 text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]"
          >
            {activeTab === 'mine' ? (
              <>
                {t.noneMine}{' '}
                <Link
                  to="/decks/new"
                  className="text-[var(--color-accent)] underline decoration-1 underline-offset-2 hover:text-[var(--color-accent-hover)] dark:text-[var(--color-accent-dark)]"
                >
                  {m().common.createDeck}
                </Link>{' '}
                {t.noneMineSuffix}
              </>
            ) : (
              t.nonePublic
            )}
          </p>
            ) : (
          <ul className="mt-4 grid list-none items-start gap-3 p-0 lg:grid-cols-2">
            {visibleDecks.map((deck) => {
              const owned = isOwned(deck, userId)
              const meta = owned
                ? `${m().deck.meaningIn(languageLabel(deck.meaning_language))} · ${visibilityLabel(deck.visibility)}`
                : `${m().deck.meaningIn(languageLabel(deck.meaning_language))} · ${m().deck.sharedBy(sharerNameFromEmail(emailByOwnerId.get(deck.owner_id)))}`

              return (
                <li
                  key={deck.id}
                  className={`flex min-w-0 flex-col gap-2 ${cardClassName}`}
                >
                  <Link
                    to={owned ? `/decks/${deck.id}` : `/decks/${deck.id}/preview`}
                    className="block min-h-[44px] min-w-0 no-underline"
                  >
                    <span className="block break-words font-medium text-[var(--color-text)] dark:text-[var(--color-text-dark)]">
                      {deck.name}
                    </span>
                    <span className="mt-0.5 block text-sm text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]">
                      {meta}
                    </span>
                  </Link>
                  {owned && userId ? (
                    // Numbers, edit and delete are rarely used: closed unless this deck needs attention.
                    <details
                      className="min-w-0 border-t border-[var(--color-border)] dark:border-[var(--color-border-dark)]"
                      open={warningMessage && warningDeckId === deck.id ? true : undefined}
                    >
                      <summary className="text-sm text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]">
                        {m().common.words(vocabCount(deck))} · {t.options}
                        <span className="sr-only">{t.optionsFor(deck.name)}</span>
                      </summary>
                      <div className="flex min-w-0 flex-col items-start gap-3 pt-2">
                        <OwnedDeckPoolSizeControl
                          deckId={deck.id}
                          deckName={deck.name}
                          ownerId={userId}
                          value={deck.active_pool_size}
                          onSaved={(next) => {
                            setDecks((prev) =>
                              prev.map((row) =>
                                row.id === deck.id ? { ...row, active_pool_size: next } : row,
                              ),
                            )
                          }}
                        />
                        {dailyNewWords ? (
                          <DailyNewWordsControl
                            deckId={deck.id}
                            deckName={deck.name}
                            userId={userId}
                            value={dailyNewWords.get(deck.id) ?? DEFAULT_DAILY_NEW_WORDS}
                            poolSize={deck.active_pool_size}
                            onSaved={(next) => {
                              setDailyNewWords((prev) => new Map(prev).set(deck.id, next))
                            }}
                          />
                        ) : null}
                        <div className="flex w-full items-center justify-between gap-3">
                          <Link
                            to={`/decks/${deck.id}/edit`}
                            aria-label={t.editDeckNamed(deck.name)}
                            className={textActionClass}
                          >
                            {t.editDeck}
                          </Link>
                          <button
                            type="button"
                            aria-label={t.deleteDeckNamed(deck.name)}
                            disabled={deletingId === deck.id}
                            onClick={() => void handleDelete(deck)}
                            className={deleteActionClass}
                          >
                            {deletingId === deck.id ? m().common.deleting : t.deleteDeck}
                          </button>
                        </div>
                      </div>
                    </details>
                  ) : (
                    <span className="text-sm text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]">{m().common.words(vocabCount(deck))}</span>
                  )}
                </li>
              )
            })}
          </ul>
            )}
          </>
        )}
      </TabPanel>
    </div>
  )
}
