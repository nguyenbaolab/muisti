import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Button, buttonPrimaryClassName, buttonSecondaryClassName } from '../components/Button'
import { DeckHeader } from '../components/DeckHeader'
import { Input } from '../components/Input'
import { LoadingState } from '../components/PageState'
import { TabPanel, Tabs } from '../components/Tabs'
import { VocabCardRow } from '../components/VocabCardRow'
import { VocabSelectionBar } from '../components/VocabSelectionBar'
import { backLinkBlockClassName } from '../components/linkClasses'
import {
  DEFAULT_DAILY_NEW_WORDS,
  loadDailyNewWords,
  newWordBlockMessage,
  type DailyNewWords,
} from '../lib/dailyNewWords'
import { foldedIncludes } from '../lib/foldSearch'
import { helsinkiIsoDate } from '../lib/helsinkiDate'
import { countNewWords, newWordBlock } from '../lib/newWords'
import { DECK_SESSION_LIMIT } from '../lib/sessionLimits'
import { supabase } from '../lib/supabase'
import { todayLocalIsoDate } from '../lib/srs'
import { deleteVocabCards, vocabDeleteConfirmMessage } from '../lib/vocabCardDelete'
import { updateVocabCard } from '../lib/vocabCardEdit'
import { GRADUATED_INTERVAL_DAYS, isDeckGraduated, isGraduated } from '../lib/wordLevels'
import type { Deck } from '../types/database'

/** A shorter list fits on a screen or two and needs no search box. */
const SEARCH_FROM_WORDS = 10

type PageStatus = 'loading' | 'notfound' | 'forbidden' | 'error' | 'ready'
type ActiveTab = 'words' | 'summary'
type WordStatus = 'Chưa học' | 'Đang học' | 'Đã thuộc'

type VocabRow = {
  id: string
  finnish_word: string
  translation: string
}

type ProgressRow = {
  vocab_item_id: string
  interval_days: number
  due_date: string
  review_count: number
  last_reviewed_at: string | null
}

/** What the new-word rule needs besides the progress rows. */
type NewWordInfo = { daily: DailyNewWords; loggedNewIds: string[] }

type WordRow = VocabRow & {
  status: WordStatus
}

function wordStatus(intervalDays: number | undefined): WordStatus {
  if (intervalDays === undefined) return 'Chưa học'
  if (isGraduated(intervalDays)) return 'Đã thuộc'
  return 'Đang học'
}

function localIsoDateFromTimestamp(iso: string): string {
  const d = new Date(iso)
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${month}-${day}`
}

function wordsWithProgress(vocabItems: VocabRow[], progress: ProgressRow[]): WordRow[] {
  const intervalByVocabId = new Map(progress.map((row) => [row.vocab_item_id, row.interval_days]))
  return vocabItems.map((item) => ({
    ...item,
    status: wordStatus(intervalByVocabId.get(item.id)),
  }))
}

function fetchDeckProgress(userId: string, deckId: string) {
  return supabase
    .from('user_vocab_progress')
    .select(
      'vocab_item_id, interval_days, due_date, review_count, last_reviewed_at, vocab_items!inner(deck_id)',
    )
    .eq('user_id', userId)
    .eq('vocab_items.deck_id', deckId)
}

/** Null when today's number cannot be read: the page then shows no number rather than a guess. */
async function fetchNewWordInfo(userId: string, deckId: string): Promise<NewWordInfo | null> {
  const [{ limits, error }, log] = await Promise.all([
    loadDailyNewWords(supabase),
    supabase
      .from('study_log')
      .select('vocab_item_id')
      .eq('user_id', userId)
      .eq('deck_id', deckId)
      .eq('log_date', helsinkiIsoDate())
      .eq('label', 'new'),
  ])
  if (error) {
    console.error('DeckDetailPage: daily new words', error)
    return null
  }
  if (log.error) console.error('DeckDetailPage: study log', log.error)
  return {
    daily: limits.get(deckId) ?? DEFAULT_DAILY_NEW_WORDS,
    loggedNewIds: ((log.data ?? []) as { vocab_item_id: string | null }[]).flatMap((row) =>
      row.vocab_item_id ? [row.vocab_item_id] : [],
    ),
  }
}

export function DeckDetailPage() {
  const { id } = useParams<{ id: string }>()

  const [status, setStatus] = useState<PageStatus>('loading')
  const [loadError, setLoadError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [deck, setDeck] = useState<Deck | null>(null)
  const [words, setWords] = useState<WordRow[]>([])
  const [progressRows, setProgressRows] = useState<ProgressRow[]>([])
  const [newWordInfo, setNewWordInfo] = useState<NewWordInfo | null>(null)
  const [activeTab, setActiveTab] = useState<ActiveTab>('words')
  const [resetting, setResetting] = useState(false)
  const [editingWordId, setEditingWordId] = useState<string | null>(null)
  const [savingWord, setSavingWord] = useState(false)
  const [editError, setEditError] = useState<string | null>(null)
  const [selecting, setSelecting] = useState(false)
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set())
  const [deletingIds, setDeletingIds] = useState<ReadonlySet<string>>(new Set())
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deleteNotice, setDeleteNotice] = useState('')
  const [query, setQuery] = useState('')
  const selectButtonRef = useRef<HTMLButtonElement>(null)
  const refocusSelectButtonRef = useRef(false)

  // The button someone pressed is gone after a delete or «Hủy»; wait until this one can take focus.
  useEffect(() => {
    if (!refocusSelectButtonRef.current || selecting || deletingIds.size > 0) return
    refocusSelectButtonRef.current = false
    selectButtonRef.current?.focus({ preventScroll: true })
  }, [selecting, deletingIds])

  useEffect(() => {
    let cancelled = false

    async function loadDetail() {
      if (!id) {
        if (!cancelled) setStatus('notfound')
        return
      }

      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (!user) {
        if (!cancelled) setStatus('notfound')
        return
      }

      const { data: deckData, error: deckError } = await supabase
        .from('decks')
        .select('*')
        .eq('id', id)
        .single()

      if (cancelled) return

      if (deckError || !deckData) {
        setStatus('notfound')
        return
      }

      const loadedDeck = deckData as Deck
      if (loadedDeck.owner_id !== user.id) {
        setStatus('forbidden')
        return
      }

      const [vocabResult, progressResult, info] = await Promise.all([
        supabase
          .from('vocab_items')
          .select('id, finnish_word, translation')
          .eq('deck_id', id)
          .order('created_at', { ascending: true }),
        fetchDeckProgress(user.id, id),
        fetchNewWordInfo(user.id, id),
      ])

      if (cancelled) return

      if (vocabResult.error || progressResult.error) {
        setLoadError(vocabResult.error?.message ?? progressResult.error?.message ?? 'Không tải được dữ liệu.')
        setStatus('error')
        return
      }

      const vocabItems = (vocabResult.data ?? []) as VocabRow[]
      const progress = (progressResult.data ?? []) as ProgressRow[]

      setDeck(loadedDeck)
      setProgressRows(progress)
      setNewWordInfo(info)
      setWords(wordsWithProgress(vocabItems, progress))
      setActionError(null)
      setSelecting(false)
      setSelectedIds(new Set())
      setDeleteError(null)
      setDeleteNotice('')
      setQuery('')
      setStatus('ready')
    }

    void loadDetail()
    return () => {
      cancelled = true
    }
  }, [id])

  async function handleResetDeck() {
    if (!id || resetting || deletingIds.size > 0) return

    const ok = window.confirm(
      'Học lại từ đầu sẽ xóa toàn bộ tiến độ ôn tập của deck này (bao gồm số lần đã ôn). Từ vựng trong deck vẫn giữ nguyên. Không thể hoàn tác. Tiếp tục?',
    )
    if (!ok) return

    setResetting(true)
    setActionError(null)

    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) {
      setActionError('Không có phiên đăng nhập.')
      setResetting(false)
      return
    }

    // DELETE cannot filter via vocab_items!inner join like SELECT — use ids from loaded words.
    const vocabIds = words.map((w) => w.id)
    const { error: deleteError } = await supabase
      .from('user_vocab_progress')
      .delete()
      .eq('user_id', user.id)
      .in('vocab_item_id', vocabIds)

    if (deleteError) {
      setActionError(deleteError.message || 'Không xóa được tiến độ. Thử lại sau.')
      setResetting(false)
      return
    }

    const progressResult = await fetchDeckProgress(user.id, id)
    if (progressResult.error) {
      setActionError(progressResult.error.message || 'Đã xóa tiến độ nhưng không tải lại được dữ liệu.')
      setResetting(false)
      return
    }

    const progress = (progressResult.data ?? []) as ProgressRow[]
    setProgressRows(progress)
    setWords((prev) =>
      wordsWithProgress(
        prev.map(({ id: wordId, finnish_word, translation }) => ({
          id: wordId,
          finnish_word,
          translation,
        })),
        progress,
      ),
    )
    setResetting(false)
  }

  async function handleSaveCard(vocabItemId: string, finnishWord: string, translation: string) {
    if (!id || savingWord) return

    setSavingWord(true)
    setEditError(null)

    const result = await updateVocabCard(supabase, {
      deckId: id,
      vocabItemId,
      finnishWord,
      translation,
      existing: words,
    })

    if (result.fields) {
      const saved = result.fields
      setWords((prev) =>
        prev.map((word) =>
          word.id === vocabItemId
            ? { ...word, finnish_word: saved.finnishWord, translation: saved.translation }
            : word,
        ),
      )
    }

    if (result.error || !result.fields) {
      const message = result.error ?? 'Không lưu được thẻ. Thử lại sau.'
      setEditError(message)
      if (result.fields) setActionError(message)
      setSavingWord(false)
      return
    }

    setEditingWordId(null)
    setSavingWord(false)
  }

  function stopSelecting() {
    setSelecting(false)
    setSelectedIds(new Set())
    setDeleteError(null)
    refocusSelectButtonRef.current = true
  }

  function toggleSelected(vocabItemId: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (!next.delete(vocabItemId)) next.add(vocabItemId)
      return next
    })
  }

  async function handleDeleteWords(vocabItemIds: string[]) {
    if (!id || !deck || resetting || deletingIds.size > 0 || vocabItemIds.length === 0) return

    const names = words.filter((word) => vocabItemIds.includes(word.id)).map((word) => word.finnish_word)
    if (!window.confirm(vocabDeleteConfirmMessage(names, deck.visibility === 'public'))) return

    setDeletingIds(new Set(vocabItemIds))
    setDeleteError(null)
    setDeleteNotice('')

    const { deletedIds, error } = await deleteVocabCards(supabase, { deckId: id, vocabItemIds })

    const deleted = new Set(deletedIds)
    setWords((prev) => prev.filter((word) => !deleted.has(word.id)))
    setProgressRows((prev) => prev.filter((row) => !deleted.has(row.vocab_item_id)))
    // What could not be deleted stays selected, ready for another try.
    setSelectedIds((prev) => new Set([...prev].filter((wordId) => !deleted.has(wordId))))
    setDeletingIds(new Set())
    setDeleteError(error)
    // A word deleted from its edit form takes the form with it.
    if (editingWordId !== null && deleted.has(editingWordId)) {
      setEditingWordId(null)
      setEditError(null)
      refocusSelectButtonRef.current = true
    }
    if (deletedIds.length > 0) {
      setDeleteNotice(`Đã xóa ${deletedIds.length} từ.`)
      if (!error) {
        setSelecting(false)
        refocusSelectButtonRef.current = true
      }
    }
  }

  if (status === 'loading') {
    return (
      <LoadingState />
    )
  }

  if (status === 'notfound') {
    return (
      <div>
        <h1>Deck</h1>
        <p className="text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]">
          Không tìm thấy deck.
        </p>
        <p className="mt-4">
          <Link to="/decks" className={backLinkBlockClassName}>
            ← Decks
          </Link>
        </p>
      </div>
    )
  }

  if (status === 'forbidden') {
    return (
      <div>
        <h1>Deck</h1>
        <p className="text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]">
          Bạn không có quyền xem trang này. Trang chi tiết chỉ dành cho chủ deck.
        </p>
        <p className="mt-4 flex flex-wrap gap-x-4 gap-y-2">
          {id ? (
            <Link to={`/decks/${id}/preview`} className={backLinkBlockClassName}>
              Xem trước deck
            </Link>
          ) : null}
          <Link to="/decks" className={backLinkBlockClassName}>
            ← Decks
          </Link>
        </p>
      </div>
    )
  }

  if (status === 'error' || !deck || !id) {
    return (
      <div>
        <h1>Deck</h1>
        <p role="alert" className="text-[var(--color-danger)] dark:text-[var(--color-danger-dark)]">
          {loadError ?? 'Không tải được dữ liệu.'}
        </p>
        <p className="mt-4">
          <Link to="/decks" className={backLinkBlockClassName}>
            ← Decks
          </Link>
        </p>
      </div>
    )
  }

  const today = todayLocalIsoDate()
  const totalWords = words.length
  const enrolledProgress = progressRows.length
  const notEnrolledCount = totalWords - enrolledProgress
  const graduatedCount = progressRows.filter((p) => isGraduated(p.interval_days)).length
  const activeCount = progressRows.filter((p) => !isGraduated(p.interval_days)).length
  const dueTodayCount = progressRows.filter((p) => p.due_date <= today).length
  const extraCandidatesCount = progressRows.filter(
    (p) => !isGraduated(p.interval_days) && p.due_date > today,
  ).length
  const showExtraPractice = dueTodayCount === 0 && extraCandidatesCount > 0
  const deckGraduated = isDeckGraduated(
    totalWords,
    progressRows.map((p) => p.interval_days),
  )
  const newWordsBlocked = newWordInfo
    ? newWordBlock(
        countNewWords(progressRows, {
          poolSize: deck.active_pool_size,
          perDay: newWordInfo.daily.today,
          localToday: today,
          now: new Date(),
          loggedNewIds: newWordInfo.loggedNewIds,
        }),
        notEnrolledCount,
      )
    : null
  const startedLabel = new Date(deck.created_at).toLocaleDateString('vi-VN')
  const reviewedDates = new Set(
    progressRows
      .filter((p) => p.last_reviewed_at !== null)
      .map((p) => localIsoDateFromTimestamp(p.last_reviewed_at as string)),
  )
  const estimatedDaysStudied = reviewedDates.size
  const deleting = deletingIds.size > 0
  const busy = editingWordId !== null || deleting || resetting
  const searchable = words.length >= SEARCH_FROM_WORDS
  const needle = searchable ? query.trim() : ''
  // The row being edited stays on screen whatever is typed in the search box.
  const shownWords = needle
    ? words.filter(
        (word) =>
          word.id === editingWordId ||
          foldedIncludes(word.finnish_word, needle) ||
          foldedIncludes(word.translation, needle),
      )
    : words

  const summaryStats: { label: string; value: number; success?: boolean }[] = [
    { label: 'Tổng số từ', value: totalWords },
    { label: 'Đã học', value: enrolledProgress },
    { label: 'Chưa học', value: notEnrolledCount },
    { label: 'Đã thuộc', value: graduatedCount, success: true },
    { label: 'Đang học', value: activeCount },
    { label: 'Đến hạn hôm nay', value: dueTodayCount },
  ]

  return (
    <div>
      <p>
        <Link to="/decks" className={backLinkBlockClassName}>
          ← Decks
        </Link>
      </p>

      <DeckHeader
        name={deck.name}
        description={deck.description}
        meaningLanguage={deck.meaning_language}
        wordCount={words.length}
        visibility={deck.visibility}
        actions={
          <>
            <Link to={`/review/${id}`} className={`${buttonPrimaryClassName} no-underline`}>
              Bắt đầu ôn tập
            </Link>
            <Link to={`/practice/${id}`} className={`${buttonSecondaryClassName} no-underline`}>
              Luyện tập
            </Link>
            {showExtraPractice ? (
              <Link to={`/review/${id}/extra`} className={`${buttonSecondaryClassName} no-underline`}>
                Ôn thêm (không tính vào lịch)
              </Link>
            ) : null}
            <Link to={`/decks/${id}/edit`} className={`${buttonSecondaryClassName} no-underline`}>
              Sửa
            </Link>
            {deckGraduated ? (
              <Button
                type="button"
                variant="secondary"
                loading={resetting}
                disabled={resetting || deleting}
                onClick={() => void handleResetDeck()}
              >
                {resetting ? 'Đang xóa tiến độ…' : 'Học lại từ đầu'}
              </Button>
            ) : null}
          </>
        }
      />
      {newWordsBlocked ? (
        <p className="mt-2 text-sm text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]">
          {newWordBlockMessage(newWordsBlocked, 'now')}
        </p>
      ) : null}
      {showExtraPractice ? (
        <p className="mt-2 text-sm text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]">
          Bạn đã ôn xong bài hôm nay.
        </p>
      ) : null}
      <details className="mt-1 text-sm text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]">
        <summary>Ôn tập hoạt động thế nào?</summary>
        <p className="mt-1">
          Bắt đầu ôn tập sẽ ôn các từ đến hạn (tối đa {DECK_SESSION_LIMIT} từ mỗi phiên) và thêm từ mới khi còn chỗ (sau đợt đầu, tối đa{' '}
          {newWordInfo ? `${newWordInfo.daily.today} từ hôm nay` : 'bằng số từ mới mỗi ngày của deck'}).
        </p>
        {showExtraPractice ? (
          <p className="mt-2">
            "Ôn thêm" cho bạn luyện các từ đang học sắp đến hạn. Kết quả chỉ để luyện tập, không thay đổi
            lịch ôn và không làm từ tốt nghiệp sớm hơn.
          </p>
        ) : null}
        <p className="mt-2">
          Chưa học: chưa bắt đầu. Đang học: đang ôn. Đã thuộc: lần ôn tiếp theo cách từ {GRADUATED_INTERVAL_DAYS} ngày trở lên. Nếu quên thì từ quay về học.
        </p>
      </details>
      {deckGraduated ? (
        <p className="mt-2 text-sm text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]">
          Chúc mừng! Bạn đã tốt nghiệp toàn bộ deck này. Mọi từ đều đã thuộc.
        </p>
      ) : null}
      {actionError ? (
        <p role="alert" className="mt-2 text-sm text-[var(--color-danger)] dark:text-[var(--color-danger-dark)]">
          {actionError}
        </p>
      ) : null}

      <Tabs
        idPrefix="deck-detail"
        ariaLabel="Nội dung deck"
        value={activeTab}
        onChange={setActiveTab}
        className="mt-6"
        tabs={[
          { id: 'words', label: 'Từ vựng' },
          { id: 'summary', label: 'Tổng kết' },
        ]}
      />

      <TabPanel idPrefix="deck-detail" labelledBy={activeTab} className="mt-6">
        {activeTab === 'words' ? (
          <>
            <p className="sr-only" role="status">
              {deleteNotice}
            </p>
            {words.length > 0 ? (
              // Stays in view in a long deck while there is a selection or an error to act on.
              <div
                className={`mb-3 space-y-2 py-2 ${
                  selecting || deleteError
                    ? 'sticky top-0 z-10 bg-[var(--color-bg)] dark:bg-[var(--color-bg-dark)]'
                    : ''
                }`}
              >
                {selecting ? (
                  <VocabSelectionBar
                    selectedCount={selectedIds.size}
                    totalCount={words.length}
                    shownCount={shownWords.length}
                    allShownSelected={shownWords.every((word) => selectedIds.has(word.id))}
                    deleting={deleting}
                    onSelectAll={() =>
                      setSelectedIds((prev) => new Set([...prev, ...shownWords.map((word) => word.id)]))
                    }
                    onClear={() => setSelectedIds(new Set())}
                    onDelete={() => void handleDeleteWords([...selectedIds])}
                    onCancel={stopSelecting}
                  />
                ) : (
                  <div className="flex justify-end">
                    <Button
                      ref={selectButtonRef}
                      type="button"
                      variant="secondary"
                      disabled={busy}
                      onClick={() => {
                        setDeleteError(null)
                        setDeleteNotice('')
                        setSelecting(true)
                      }}
                    >
                      Chọn để xóa
                    </Button>
                  </div>
                )}
                {deleteError ? (
                  <p role="alert" className="text-sm text-[var(--color-danger)] dark:text-[var(--color-danger-dark)]">
                    {deleteError}
                  </p>
                ) : null}
              </div>
            ) : null}
            {searchable ? (
              <div className="mb-3">
                <Input
                  label="Tìm từ hoặc nghĩa"
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  autoComplete="off"
                />
                <p className="sr-only" aria-live="polite">
                  {needle ? `${shownWords.length} từ khớp` : ''}
                </p>
              </div>
            ) : null}
            {words.length > 0 && shownWords.length === 0 ? (
              <p className="text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]">Không có từ nào khớp.</p>
            ) : null}
            {words.length === 0 ? (
              <p className="text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]">
                Deck này chưa có từ vựng.
              </p>
            ) : (
              <table
                className={`w-full table-fixed border-collapse text-left ${shownWords.length === 0 ? 'hidden' : ''}`}
              >
                <caption className="sr-only">{`Danh sách từ vựng của deck ${deck.name}`}</caption>
                <thead>
                  <tr className="border-b border-[var(--color-border)] dark:border-[var(--color-border-dark)]">
                    {selecting ? (
                      <th scope="col" className="w-9 py-2">
                        <span className="sr-only">Chọn</span>
                      </th>
                    ) : null}
                    <th
                      scope="col"
                      className="py-2 pr-3 text-xs font-normal text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]"
                    >
                      Tiếng Phần Lan
                    </th>
                    <th
                      scope="col"
                      className="py-2 pr-3 text-xs font-normal text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]"
                    >
                      Nghĩa
                    </th>
                    <th
                      scope="col"
                      className="hidden py-2 pr-3 text-xs font-normal text-[var(--color-text-muted)] sm:table-cell dark:text-[var(--color-text-muted-dark)]"
                    >
                      Trạng thái
                    </th>
                    {selecting ? null : (
                      <th scope="col" className="w-[4rem] py-2 text-right text-xs font-normal">
                        <span className="sr-only">Sửa thẻ</span>
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {shownWords.map((item) => (
                    <VocabCardRow
                      key={item.id}
                      item={item}
                      showStatus
                      editing={editingWordId === item.id}
                      saving={savingWord && editingWordId === item.id}
                      saveError={editingWordId === item.id ? editError : null}
                      editLocked={deleting || (editingWordId !== null && editingWordId !== item.id)}
                      selecting={selecting}
                      selected={selectedIds.has(item.id)}
                      onToggleSelected={() => toggleSelected(item.id)}
                      deleteLocked={
                        deleting || resetting || savingWord || (editingWordId !== null && editingWordId !== item.id)
                      }
                      deleting={deletingIds.has(item.id)}
                      onDelete={() => void handleDeleteWords([item.id])}
                      onStartEdit={() => {
                        setEditError(null)
                        setEditingWordId(item.id)
                      }}
                      onCancel={() => {
                        if (savingWord) return
                        setEditError(null)
                        setEditingWordId(null)
                      }}
                      onSave={(finnishWord, translation) => {
                        void handleSaveCard(item.id, finnishWord, translation)
                      }}
                    />
                  ))}
                </tbody>
              </table>
            )}
          </>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-x-8 gap-y-6 sm:grid-cols-3">
              {summaryStats.map((stat) => (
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
                    {stat.value}
                  </p>
                </div>
              ))}
            </div>
            <details className="mt-8 border-t border-[var(--color-border)] pt-2 text-sm text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)] dark:border-[var(--color-border-dark)]">
              <summary>Cách tính các số này</summary>
              <div className="mt-1 space-y-1">
                <p>Đã học gồm cả Đã thuộc. Đến hạn hôm nay gồm cả từ đã quá hạn.</p>
                <p>Bắt đầu học từ: {startedLabel} (ước lượng theo ngày tạo deck)</p>
                <p>Số ngày đã ôn (ước lượng): {estimatedDaysStudied} ngày</p>
                <p>Số liệu ước lượng dựa trên lần ôn gần nhất của mỗi từ, có thể thấp hơn thực tế.</p>
              </div>
            </details>
          </>
        )}
      </TabPanel>
    </div>
  )
}
