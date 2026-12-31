import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { buttonPrimaryClassName, buttonSuccessClassName } from '../components/Button'
import { cardClassName } from '../components/Card'
import { DailyNewWordsControl } from '../components/DailyNewWordsControl'
import { OwnedDeckPoolSizeControl } from '../components/OwnedDeckPoolSizeControl'
import { LoadingState } from '../components/PageState'
import { TabPanel, Tabs } from '../components/Tabs'
import { DECK_START_REVIEW_POOL_HINT } from '../lib/deckLimits'
import {
  DEFAULT_DAILY_NEW_WORDS,
  loadDailyNewWords,
  type DailyNewWords,
} from '../lib/dailyNewWords'
import { languageLabel, sharerNameFromEmail, visibilityLabel } from '../lib/deckLabels'
import { supabase } from '../lib/supabase'
import type { Deck, Profile } from '../types/database'

type DeckListRow = Deck & {
  vocab_items: { count: number }[] | null
}

type DeckTab = 'mine' | 'public'

function vocabCount(deck: DeckListRow): number {
  return deck.vocab_items?.[0]?.count ?? 0
}

function isOwned(deck: DeckListRow, userId: string | null): boolean {
  return userId !== null && deck.owner_id === userId
}

export function DecksPage() {
  const location = useLocation()
  const {
    success: successMessage,
    warning: warningMessage,
    warningDeckId,
  } = (location.state as { success?: string; warning?: string; warningDeckId?: string } | null) ?? {}

  const [userId, setUserId] = useState<string | null>(null)
  const [decks, setDecks] = useState<DeckListRow[]>([])
  const [emailByOwnerId, setEmailByOwnerId] = useState<Map<string, string>>(new Map())
  // Null when they cannot be read: no control is better than one showing a wrong number.
  const [dailyNewWords, setDailyNewWords] = useState<Map<string, DailyNewWords> | null>(null)
  const [dailyNewWordsFailed, setDailyNewWordsFailed] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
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
          setError('Không có phiên đăng nhập.')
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
        setError(fetchError.message)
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
  }, [])

  async function handleDelete(deck: DeckListRow) {
    const ok = window.confirm(
      'Xóa deck sẽ xóa luôn toàn bộ từ vựng và tiến độ ôn tập. Không thể hoàn tác. Tiếp tục?',
    )
    if (!ok) return

    setDeletingId(deck.id)
    setError(null)

    const { error: deleteError } = await supabase.from('decks').delete().eq('id', deck.id)
    setDeletingId(null)

    if (deleteError) {
      setError(deleteError.message)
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

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="mb-0">Decks</h1>
        <div className="flex flex-wrap items-center gap-2">
          <Link to="/practice-file" className={`${buttonSuccessClassName} no-underline`}>
            Luyện file tự do
          </Link>
          <Link to="/decks/new" className={`${buttonPrimaryClassName} no-underline`}>
            Tạo deck mới
          </Link>
        </div>
      </div>
      <details className="mt-2 text-sm text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]">
        <summary>Cách học</summary>
        <p className="mt-1">
          Mỗi ngày vào một hoặc vài deck để học từ mới và ôn bài, sau đó vào Ôn tập để ôn thêm một lượt.
        </p>
        <p className="mt-2">
          Hoặc dùng &quot;Luyện file tự do&quot; để upload file từ vựng và luyện nhanh, không lưu vào deck.
        </p>
        <p className="mt-2 break-words">{DECK_START_REVIEW_POOL_HINT}</p>
      </details>

      <Tabs
        idPrefix="decks"
        ariaLabel="Loại deck"
        value={activeTab}
        onChange={setActiveTab}
        className="mt-6"
        tabs={[
          { id: 'mine', label: 'Cá nhân', count: loading ? undefined : mineCount },
          { id: 'public', label: 'Public', count: loading ? undefined : publicCount },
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
          Không tải được số từ mới mỗi ngày. Tải lại trang để thử lại.
        </p>
      ) : null}

      <TabPanel idPrefix="decks" labelledBy={activeTab} className="mt-6">
        {loading ? (
          <LoadingState />
        ) : (
          <>
            {activeTab === 'public' ? (
              <p className="text-sm text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]">
                Deck công khai của người khác. Bấm vào để xem trước, rồi clone về để học.
              </p>
            ) : null}
            {visibleDecks.length === 0 ? (
          <p
            className="mt-2 text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]"
          >
            {activeTab === 'mine' ? (
              <>
                Bạn chưa có deck nào.{' '}
                <Link
                  to="/decks/new"
                  className="text-[var(--color-accent)] underline decoration-1 underline-offset-2 hover:text-[var(--color-accent-hover)] dark:text-[var(--color-accent-dark)]"
                >
                  Tạo deck mới
                </Link>{' '}
                để bắt đầu.
              </>
            ) : (
              'Chưa có deck công khai nào.'
            )}
          </p>
            ) : (
          <ul className="mt-4 grid list-none items-start gap-3 p-0 lg:grid-cols-2">
            {visibleDecks.map((deck) => {
              const owned = isOwned(deck, userId)
              const meta = owned
                ? `Nghĩa: ${languageLabel(deck.meaning_language)} · ${visibilityLabel(deck.visibility)}`
                : `Nghĩa: ${languageLabel(deck.meaning_language)} · Chia sẻ bởi ${sharerNameFromEmail(emailByOwnerId.get(deck.owner_id))}`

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
                        {vocabCount(deck)} từ · Tùy chọn
                        <span className="sr-only"> cho deck {deck.name}</span>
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
                            aria-label={`Sửa deck ${deck.name}`}
                            className={textActionClass}
                          >
                            Sửa deck
                          </Link>
                          <button
                            type="button"
                            aria-label={`Xóa deck ${deck.name}`}
                            disabled={deletingId === deck.id}
                            onClick={() => void handleDelete(deck)}
                            className={deleteActionClass}
                          >
                            {deletingId === deck.id ? 'Đang xóa…' : 'Xóa deck'}
                          </button>
                        </div>
                      </div>
                    </details>
                  ) : (
                    <span className="text-sm text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]">{vocabCount(deck)} từ</span>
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
