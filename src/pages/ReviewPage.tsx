import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useMatch, useParams } from 'react-router-dom'
import { Button, buttonPrimaryClassName, buttonSecondaryClassName } from '../components/Button'
import { Input } from '../components/Input'
import { backLinkClassName } from '../components/linkClasses'
import { VocabTable } from '../components/VocabTable'
import { DECK_SESSION_LIMIT, MIX_SESSION_LIMIT } from '../lib/sessionLimits'
import {
  advanceSession,
  applyWrong,
  type SessionCard,
} from '../lib/session'
import { labelForReviewCount } from '../lib/studyLog'
import { studyLog } from '../lib/studyLogService'
import { supabase } from '../lib/supabase'
import { computeNextReview, todayLocalIsoDate } from '../lib/srs'
import type { ReviewQueueItem, VocabItem } from '../types/database'

type PageState = 'setup' | 'loading' | 'reviewing' | 'empty' | 'done' | 'error'
type AskMode = 'type' | 'mcq'
type McqDirection = 'meaning' | 'word'
type Form = 'type' | 'mcq_meaning' | 'mcq_word'

type ProgressJoinRow = {
  id: string
  vocab_item_id: string
  ease_factor: number
  interval_days: number
  review_count: number
  vocab_items: VocabItem | VocabItem[] | null
}

const LOAD_ERROR_COPY = 'Không tải được dữ liệu ôn tập. Thử lại sau.'
const ENROLL_ERROR_COPY = 'Không thêm được từ mới. Thử lại sau.'
const EXTRA_MODE_LABEL = 'Ôn thêm, không tính vào lịch'

const mutedTextClassName =
  'text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]'

const checkboxClassName =
  'mt-1 accent-[var(--color-accent)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)] dark:accent-[var(--color-accent-dark)] dark:focus-visible:outline-[var(--color-accent-dark)]'

const extraBadgeClassName =
  `inline-block rounded-base border border-[var(--color-border)] px-2 py-0.5 text-xs ${mutedTextClassName} dark:border-[var(--color-border-dark)]`

function shuffle<T>(items: T[]): T[] {
  const next = [...items]
  for (let i = next.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    const tmp = next[i]
    next[i] = next[j]
    next[j] = tmp
  }
  return next
}

function normalizeAnswer(value: string): string {
  return value.trim().toLowerCase()
}

function weightOf(form: Form): number {
  return form === 'type' ? 2 : 1
}

function pickForm(forms: Form[]): Form {
  const total = forms.reduce((s, f) => s + weightOf(f), 0)
  let r = Math.random() * total
  for (const f of forms) {
    r -= weightOf(f)
    if (r < 0) return f
  }
  return forms[forms.length - 1]
}

function pickMcqOptions(correct: string, pool: string[]): string[] | null {
  const seen = new Set<string>()
  const distractors: string[] = []
  const correctNorm = normalizeAnswer(correct)

  for (const word of shuffle(pool)) {
    const norm = normalizeAnswer(word)
    if (!norm || norm === correctNorm || seen.has(norm)) continue
    seen.add(norm)
    distractors.push(word)
    if (distractors.length === 3) break
  }

  if (distractors.length < 3) return null
  return shuffle([correct, ...distractors])
}

function mapQueueRow(row: ProgressJoinRow): ReviewQueueItem | null {
  const vocab = Array.isArray(row.vocab_items) ? row.vocab_items[0] : row.vocab_items
  if (!vocab) return null
  return {
    progressId: row.id,
    vocabItemId: row.vocab_item_id,
    finnishWord: vocab.finnish_word,
    translation: vocab.translation,
    easeFactor: row.ease_factor,
    intervalDays: row.interval_days,
    reviewCount: row.review_count,
  }
}

/** Schema defaults on user_vocab_progress: ease_factor 2.5, interval_days 0, review_count 0. */
const ENROLL_EASE_FACTOR = 2.5
const ENROLL_INTERVAL_DAYS = 0
const ENROLL_REVIEW_COUNT = 0

async function enrollActivePool(
  userId: string,
  deckId: string,
  todayIso: string,
): Promise<{ fatalError: string | null; enrolledCount: number }> {
  const { data: deckData, error: deckError } = await supabase
    .from('decks')
    .select('active_pool_size')
    .eq('id', deckId)
    .single()

  if (deckError) {
    console.error('enrollActivePool: deck', deckError)
    return { fatalError: ENROLL_ERROR_COPY, enrolledCount: 0 }
  }

  const poolSize = deckData?.active_pool_size as number

  const { data: activeRows, error: activeError } = await supabase
    .from('user_vocab_progress')
    .select('id, vocab_items!inner(deck_id)')
    .eq('user_id', userId)
    .eq('vocab_items.deck_id', deckId)
    .lt('interval_days', 30)

  if (activeError) {
    console.error('enrollActivePool: active', activeError)
    return { fatalError: ENROLL_ERROR_COPY, enrolledCount: 0 }
  }

  const activeCount = (activeRows ?? []).length
  const needed = poolSize - activeCount
  if (needed <= 0) {
    return { fatalError: null, enrolledCount: 0 }
  }

  const { data: existingProgress, error: existingError } = await supabase
    .from('user_vocab_progress')
    .select('vocab_item_id, vocab_items!inner(deck_id)')
    .eq('user_id', userId)
    .eq('vocab_items.deck_id', deckId)

  const { data: allVocabItems, error: vocabIdsError } = await supabase
    .from('vocab_items')
    .select('id')
    .eq('deck_id', deckId)

  if (existingError) {
    console.error('enrollActivePool: existing', existingError)
    return { fatalError: ENROLL_ERROR_COPY, enrolledCount: 0 }
  }
  if (vocabIdsError) {
    console.error('enrollActivePool: vocabIds', vocabIdsError)
    return { fatalError: ENROLL_ERROR_COPY, enrolledCount: 0 }
  }

  const enrolled = new Set(
    ((existingProgress ?? []) as { vocab_item_id: string }[]).map((row) => row.vocab_item_id),
  )
  const candidates = shuffle(
    ((allVocabItems ?? []) as { id: string }[])
      .map((row) => row.id)
      .filter((id) => !enrolled.has(id)),
  )
  const selected = candidates.slice(0, needed)
  if (selected.length === 0) {
    return { fatalError: null, enrolledCount: 0 }
  }

  const rowsToInsert = selected.map((vocabItemId) => ({
    user_id: userId,
    vocab_item_id: vocabItemId,
    ease_factor: ENROLL_EASE_FACTOR,
    interval_days: ENROLL_INTERVAL_DAYS,
    due_date: todayIso,
    review_count: ENROLL_REVIEW_COUNT,
  }))

  const { error: insertError } = await supabase.from('user_vocab_progress').insert(rowsToInsert)

  if (insertError) {
    // Concurrent tab may have already inserted the same (user_id, vocab_item_id).
    // Unique violation (23505) is expected then — continue; due queue still works.
    if (insertError.code === '23505') {
      return { fatalError: null, enrolledCount: 0 }
    }
    console.error('enrollActivePool: insert', insertError)
    return { fatalError: ENROLL_ERROR_COPY, enrolledCount: 0 }
  }

  return { fatalError: null, enrolledCount: rowsToInsert.length }
}

export function ReviewPage() {
  const { deckId } = useParams<{ deckId?: string }>()
  const scopedDeckId = deckId?.trim() || null
  const extraMode = useMatch('/review/:deckId/extra') !== null
  const reviewMode: 'mix' | 'deck' = scopedDeckId ? 'deck' : 'mix'

  const [pageState, setPageState] = useState<PageState>('setup')
  const [typeEnabled, setTypeEnabled] = useState(true)
  const [mcqMeaningEnabled, setMcqMeaningEnabled] = useState(true)
  const [mcqWordEnabled, setMcqWordEnabled] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [queue, setQueue] = useState<SessionCard[]>([])
  const [askMode, setAskMode] = useState<AskMode>('type')
  const [mcqDirection, setMcqDirection] = useState<McqDirection>('word')
  const [mcqOptions, setMcqOptions] = useState<string[]>([])
  const [typedAnswer, setTypedAnswer] = useState('')
  const [selectedOption, setSelectedOption] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<{ correct: boolean; debtAdd: number } | null>(null)
  const [saving, setSaving] = useState(false)
  const [finnishPool, setFinnishPool] = useState<string[]>([])
  const [meaningPool, setMeaningPool] = useState<string[]>([])
  const [completedCards, setCompletedCards] = useState<SessionCard[]>([])
  const [sessionStartTime, setSessionStartTime] = useState<number | null>(null)
  const [enrolledCount, setEnrolledCount] = useState(0)
  const [remainingDue, setRemainingDue] = useState<number | null>(null)
  const [deckName, setDeckName] = useState<string | null>(null)
  const [ownerChecked, setOwnerChecked] = useState(() => !scopedDeckId)
  const [initialSessionSize, setInitialSessionSize] = useState(0)
  const [correctAttempts, setCorrectAttempts] = useState(0)
  const [wrongAttempts, setWrongAttempts] = useState(0)
  const [plannedAttempts, setPlannedAttempts] = useState(0)
  const [elapsedSec, setElapsedSec] = useState(0)
  const [questionNumber, setQuestionNumber] = useState(0)
  const typedInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (!scopedDeckId) {
      setDeckName(null)
      setOwnerChecked(true)
      return
    }

    setDeckName(null)
    setOwnerChecked(false)

    let cancelled = false

    async function checkOwner() {
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (!user || cancelled) return

      const { data: deckOwnerData, error: deckOwnerError } = await supabase
        .from('decks')
        .select('owner_id, name')
        .eq('id', scopedDeckId)
        .single()

      if (cancelled) return

      if (deckOwnerError || !deckOwnerData) {
        setError('Không tìm thấy deck.')
        setPageState('error')
        return
      }

      if (deckOwnerData.owner_id !== user.id) {
        setError(
          'Đây là deck của người khác. Vào trang xem trước để Clone về deck của bạn trước khi học.',
        )
        setPageState('error')
        return
      }

      setDeckName(deckOwnerData.name)
      setOwnerChecked(true)
    }

    void checkOwner()

    return () => {
      cancelled = true
    }
  }, [scopedDeckId])

  const enabledForms: Form[] = [
    ...(typeEnabled ? (['type'] as const) : []),
    ...(mcqMeaningEnabled ? (['mcq_meaning'] as const) : []),
    ...(mcqWordEnabled ? (['mcq_word'] as const) : []),
  ]

  function presentCard(
    nextQueue: SessionCard[],
    forms: Form[],
    finnishWords: string[],
    meanings: string[],
  ) {
    const card = nextQueue[0]
    if (!card) return
    setQuestionNumber((n) => n + 1)
    let form = pickForm(forms)
    let options: string[] = []
    if (form === 'mcq_word') {
      const mcq = pickMcqOptions(card.finnishWord, finnishWords)
      if (mcq) {
        options = mcq
      } else {
        // Fewer than 3 unique distractors (after excluding the correct
        // answer and duplicates) — cannot build a 4-choice MCQ. Fall
        // back to typing for this prompt only, even if setup was MCQ-only.
        form = 'type'
      }
    } else if (form === 'mcq_meaning') {
      const mcq = pickMcqOptions(card.translation, meanings)
      if (mcq) {
        options = mcq
      } else {
        form = 'type'
      }
    }
    if (form === 'type') {
      setAskMode('type')
    } else {
      setAskMode('mcq')
      setMcqDirection(form === 'mcq_meaning' ? 'meaning' : 'word')
    }
    setMcqOptions(options)
    setTypedAnswer('')
    setSelectedOption(null)
    setFeedback(null)
    setError(null)
  }

  async function startReview() {
    if (enabledForms.length === 0) return

    setPageState('loading')
    setSessionStartTime(Date.now())
    setCompletedCards([])
    setEnrolledCount(0)
    setRemainingDue(null)
    setError(null)
    setCorrectAttempts(0)
    setWrongAttempts(0)
    setElapsedSec(0)
    setQuestionNumber(0)

    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) {
      setError('Không có phiên đăng nhập.')
      setPageState('error')
      return
    }

    if (extraMode && !scopedDeckId) {
      setError('Không tìm thấy deck.')
      setPageState('error')
      return
    }

    if (scopedDeckId) {
      const { data: deckOwnerData, error: deckOwnerError } = await supabase
        .from('decks')
        .select('owner_id')
        .eq('id', scopedDeckId)
        .single()

      if (deckOwnerError || !deckOwnerData) {
        setError('Không tìm thấy deck.')
        setPageState('error')
        return
      }

      if (deckOwnerData.owner_id !== user.id) {
        setError(
          'Đây là deck của người khác. Vào trang xem trước để Clone về deck của bạn trước khi học.',
        )
        setPageState('error')
        return
      }
    }

    const today = todayLocalIsoDate()

    if (scopedDeckId && !extraMode) {
      const enroll = await enrollActivePool(user.id, scopedDeckId, today)
      if (enroll.fatalError) {
        setError(enroll.fatalError)
        setPageState('setup')
        return
      }
      setEnrolledCount(enroll.enrolledCount)
    }

    // Mix: all own due progress rows, no extra deck/visibility join.
    // Deck: due rows whose vocab belongs to that deck (inner join).
    // Extra: not-yet-due active words on this deck (no enroll, no persist).
    let progressQuery
    if (extraMode && scopedDeckId) {
      progressQuery = supabase
        .from('user_vocab_progress')
        .select('id, vocab_item_id, ease_factor, interval_days, review_count, vocab_items!inner(*)')
        .eq('user_id', user.id)
        .eq('vocab_items.deck_id', scopedDeckId)
        .lt('interval_days', 30)
        .gt('due_date', today)
        .order('due_date', { ascending: true })
        .limit(20)
    } else {
      progressQuery = supabase
        .from('user_vocab_progress')
        .select(
          scopedDeckId
            ? 'id, vocab_item_id, ease_factor, interval_days, review_count, vocab_items!inner(*)'
            : 'id, vocab_item_id, ease_factor, interval_days, review_count, vocab_items(*)',
        )
        .eq('user_id', user.id)
        .lte('due_date', today)

      if (scopedDeckId) {
        progressQuery = progressQuery
          .eq('vocab_items.deck_id', scopedDeckId)
          .order('due_date', { ascending: true })
          .order('id', { ascending: true })
          .limit(DECK_SESSION_LIMIT)
      } else {
        progressQuery = progressQuery
          .order('due_date', { ascending: true })
          .order('id', { ascending: true })
          .limit(MIX_SESSION_LIMIT)
      }
    }

    let vocabQuery = supabase.from('vocab_items').select('finnish_word, translation')
    if (scopedDeckId) {
      vocabQuery = vocabQuery.eq('deck_id', scopedDeckId)
    }

    const [progressResult, vocabResult] = await Promise.all([progressQuery, vocabQuery])

    if (progressResult.error) {
      console.error(progressResult.error)
      setError(LOAD_ERROR_COPY)
      setPageState('error')
      return
    }
    if (vocabResult.error) {
      console.error(vocabResult.error)
      setError(LOAD_ERROR_COPY)
      setPageState('error')
      return
    }

    const items = ((progressResult.data ?? []) as ProgressJoinRow[])
      .map(mapQueueRow)
      .filter((item): item is ReviewQueueItem => item !== null)
      .map((item) => ({
        ...item,
        wrongCount: 0,
        totalWrong: 0,
        repeatDebt: 0,
        persisted: false,
      }))

    if (items.length === 0) {
      setQueue([])
      setPageState('empty')
      return
    }

    const vocabRows = (vocabResult.data ?? []) as Pick<VocabItem, 'finnish_word' | 'translation'>[]
    const pool = vocabRows.map((row) => row.finnish_word)
    const meanings = vocabRows.map((row) => row.translation)
    const shuffled = shuffle(items)
    setInitialSessionSize(shuffled.length)
    setPlannedAttempts(shuffled.length)
    setFinnishPool(pool)
    setMeaningPool(meanings)
    setQueue(shuffled)
    presentCard(shuffled, enabledForms, pool, meanings)
    setPageState('reviewing')
  }

  async function persistCard(card: SessionCard): Promise<string | null> {
    if (extraMode) return null

    const next = computeNextReview({
      easeFactor: card.easeFactor,
      intervalDays: card.intervalDays,
      reviewCount: card.reviewCount,
      wrongCount: card.wrongCount,
    })

    const { error: updateError } = await supabase
      .from('user_vocab_progress')
      .update({
        ease_factor: next.easeFactor,
        interval_days: next.intervalDays,
        due_date: next.dueDate,
        review_count: card.reviewCount + 1,
        last_reviewed_at: new Date().toISOString(),
      })
      .eq('id', card.progressId)

    if (updateError) {
      console.error(updateError)
      return 'Không lưu được câu trả lời. Thử lại.'
    }

    // Study log: one entry per card per day, labelled from review_count before this update
    // (0 = first time = new). Fire and forget: a failed log write must never block studying.
    // Extra mode returns above and is not logged; free file practice has no such path at all.
    void studyLog.logCard(card.vocabItemId, labelForReviewCount(card.reviewCount))
    return null
  }

  function checkAnswer(card: SessionCard): boolean {
    if (askMode === 'type') {
      return normalizeAnswer(typedAnswer) === normalizeAnswer(card.finnishWord)
    }
    const correctValue = mcqDirection === 'meaning' ? card.translation : card.finnishWord
    return selectedOption !== null && selectedOption === correctValue
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const card = queue[0]
    if (!card || feedback || saving) return
    if (askMode === 'mcq' && selectedOption === null) return
    if (askMode === 'type' && typedAnswer.trim() === '') return

    const correct = checkAnswer(card)
    if (!correct) {
      const nextTotalWrong = card.totalWrong + 1
      const debtAdd = nextTotalWrong === 1 ? 3 : nextTotalWrong === 2 ? 2 : 1
      setQueue((prev) => {
        const current = prev[0]
        if (!current) return prev
        return [applyWrong(current), ...prev.slice(1)]
      })
      setFeedback({ correct: false, debtAdd })
      return
    }

    if (extraMode) {
      setFeedback({ correct: true, debtAdd: 0 })
      return
    }

    if (!card.persisted) {
      setSaving(true)
      const persistError = await persistCard(card)
      setSaving(false)
      if (persistError) {
        setError(persistError)
        return
      }
      setQueue((prev) => {
        const current = prev[0]
        if (!current) return prev
        return [{ ...current, persisted: true }, ...prev.slice(1)]
      })
    }
    setFeedback({ correct: true, debtAdd: 0 })
  }

  async function loadRemainingDue() {
    if (extraMode) {
      setRemainingDue(null)
      return
    }

    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) {
      setRemainingDue(null)
      return
    }

    const today = todayLocalIsoDate()
    const remainingQuery = scopedDeckId
      ? supabase
          .from('user_vocab_progress')
          .select('id, vocab_items!inner(deck_id)', { count: 'exact', head: true })
          .eq('user_id', user.id)
          .eq('vocab_items.deck_id', scopedDeckId)
          .lte('due_date', today)
      : supabase
          .from('user_vocab_progress')
          .select('id', { count: 'exact', head: true })
          .eq('user_id', user.id)
          .lte('due_date', today)

    const { count, error: remainingError } = await remainingQuery

    if (remainingError) {
      console.error(remainingError)
      setRemainingDue(null)
      return
    }

    setRemainingDue(typeof count === 'number' ? count : null)
  }

  async function handleNext() {
    if (!feedback || saving) return

    const current = queue[0]
    if (!current) return

    if (feedback.correct) {
      setCorrectAttempts((n) => n + 1)
    } else {
      setWrongAttempts((n) => n + 1)
      setPlannedAttempts((p) => p + feedback.debtAdd)
    }

    const result = advanceSession(queue, completedCards, feedback.correct, initialSessionSize)
    setQueue(result.queue)
    setCompletedCards(result.completedCards)
    if (result.done) {
      // Await so done screen never paints with remainingDue still null (deck flash).
      // loadRemainingDue handles mix/extra by setting null quickly; guards errors as null.
      try {
        await loadRemainingDue()
      } catch (err) {
        console.error(err)
        setRemainingDue(null)
      }
      setPageState('done')
      return
    }
    presentCard(result.queue, enabledForms, finnishPool, meaningPool)
  }

  async function submitMcqChoice(chosen: string) {
    const card = queue[0]
    if (!card || feedback || saving) return

    const correctValue = mcqDirection === 'meaning' ? card.translation : card.finnishWord
    const correct = chosen === correctValue
    if (!correct) {
      const nextTotalWrong = card.totalWrong + 1
      const debtAdd = nextTotalWrong === 1 ? 3 : nextTotalWrong === 2 ? 2 : 1
      setQueue((prev) => {
        const current = prev[0]
        if (!current) return prev
        return [applyWrong(current), ...prev.slice(1)]
      })
      setFeedback({ correct: false, debtAdd })
      return
    }

    if (extraMode) {
      setFeedback({ correct: true, debtAdd: 0 })
      return
    }

    if (!card.persisted) {
      setSaving(true)
      const persistError = await persistCard(card)
      setSaving(false)
      if (persistError) {
        setError(persistError)
        return
      }
      setQueue((prev) => {
        const current = prev[0]
        if (!current) return prev
        return [{ ...current, persisted: true }, ...prev.slice(1)]
      })
    }
    setFeedback({ correct: true, debtAdd: 0 })
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (pageState !== 'reviewing') return

      if (feedback) {
        if (event.key === 'Enter') {
          event.preventDefault()
          void handleNext()
        }
        return
      }

      if (askMode === 'mcq' && !saving) {
        const key = event.key.toUpperCase()
        const index = key.charCodeAt(0) - 65
        if (key.length === 1 && index >= 0 && index < mcqOptions.length) {
          event.preventDefault()
          const chosen = mcqOptions[index]
          setSelectedOption(chosen)
          void submitMcqChoice(chosen)
        }
      }
    }

    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [pageState, feedback, askMode, mcqDirection, mcqOptions, saving, queue, handleNext, submitMcqChoice])

  useEffect(() => {
    if (pageState === 'reviewing' && askMode === 'type' && !feedback) {
      typedInputRef.current?.focus()
    }
  }, [pageState, askMode, feedback, queue])

  useEffect(() => {
    if (pageState !== 'reviewing') return
    const id = setInterval(() => {
      if (sessionStartTime !== null) {
        setElapsedSec(Math.floor((Date.now() - sessionStartTime) / 1000))
      }
    }, 1000)
    return () => clearInterval(id)
  }, [pageState, sessionStartTime])

  const card = queue[0]
  const startDisabled = enabledForms.length === 0 || (Boolean(scopedDeckId) && !ownerChecked)

  if (pageState === 'setup') {
    const scopeLine =
      reviewMode === 'deck'
        ? deckName
          ? `Deck: ${deckName}`
          : 'Đang kiểm tra deck…'
        : 'Tất cả từ đang đến hạn'

    return (
      <div className="mx-auto w-full max-w-xl">
        <h1>Ôn tập hôm nay</h1>
        {extraMode ? <div className={`mt-2 ${extraBadgeClassName}`}>{EXTRA_MODE_LABEL}</div> : null}
        <div className={`${extraMode ? 'mt-2 ' : ''}${mutedTextClassName}`}>{scopeLine}</div>
        <p className={`mt-2 text-sm ${mutedTextClassName}`}>
          {extraMode
            ? 'Luyện các từ đang học chưa đến hạn. Kết quả không ghi vào lịch ôn.'
            : scopedDeckId
              ? `Ôn các từ đến hạn của deck này (tối đa ${DECK_SESSION_LIMIT} từ mỗi phiên) và tự thêm từ mới cho đủ số từ học cùng lúc.`
              : `Chỉ ôn các từ đến hạn trong mọi deck (tối đa ${MIX_SESSION_LIMIT} từ mỗi phiên), không thêm từ mới. Muốn học từ mới, hãy vào một deck.`}
        </p>

        <fieldset className="mt-8 w-full border-0 p-0">
          <legend className={`mb-2 block text-xs ${mutedTextClassName}`}>Hình thức hỏi</legend>
          <div className="flex flex-col gap-3">
            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                type="checkbox"
                checked={typeEnabled}
                onChange={(e) => setTypeEnabled(e.target.checked)}
                className={checkboxClassName}
              />
              <span>
                <span className="block text-sm font-medium text-[var(--color-text)] dark:text-[var(--color-text-dark)]">
                  Gõ chữ
                </span>
                <span className={`mt-0.5 block text-xs ${mutedTextClassName}`}>
                  Hiện nghĩa → gõ từ Phần
                </span>
              </span>
            </label>
            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                type="checkbox"
                checked={mcqMeaningEnabled}
                onChange={(e) => setMcqMeaningEnabled(e.target.checked)}
                className={checkboxClassName}
              />
              <span>
                <span className="block text-sm font-medium text-[var(--color-text)] dark:text-[var(--color-text-dark)]">
                  Trắc nghiệm chọn nghĩa
                </span>
                <span className={`mt-0.5 block text-xs ${mutedTextClassName}`}>
                  Hiện từ Phần → chọn nghĩa
                </span>
              </span>
            </label>
            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                type="checkbox"
                checked={mcqWordEnabled}
                onChange={(e) => setMcqWordEnabled(e.target.checked)}
                className={checkboxClassName}
              />
              <span>
                <span className="block text-sm font-medium text-[var(--color-text)] dark:text-[var(--color-text-dark)]">
                  Trắc nghiệm chọn từ
                </span>
                <span className={`mt-0.5 block text-xs ${mutedTextClassName}`}>
                  Hiện nghĩa → chọn từ Phần
                </span>
              </span>
            </label>
          </div>
        </fieldset>

        <p className={`mt-3 text-sm ${mutedTextClassName}`}>
          Chọn ít nhất một hình thức. Gõ chữ được ưu tiên khoảng 2× mỗi loại trắc nghiệm.
        </p>
        <p className={`mt-2 hidden text-sm sm:block ${mutedTextClassName}`} aria-hidden="true">
          Gõ chữ: Enter để trả lời. Trắc nghiệm: nhấn A, B, C hoặc D.
        </p>

        <div className="mt-8">
          <Button
            type="button"
            variant="primary"
            disabled={startDisabled}
            onClick={() => void startReview()}
          >
            Bắt đầu ôn tập
          </Button>
          {error ? (
            <div
              className="mt-2 text-sm text-[var(--color-danger)] dark:text-[var(--color-danger-dark)]"
              role="alert"
            >
              {error}
            </div>
          ) : null}
          {enabledForms.length === 0 ? (
            <div className={`mt-2 text-sm ${mutedTextClassName}`} role="status">
              Chọn ít nhất một hình thức hỏi.
            </div>
          ) : null}
        </div>
      </div>
    )
  }

  if (pageState === 'loading') {
    return (
      <div className="mx-auto w-full max-w-xl">
        <div className={mutedTextClassName} role="status">
          Đang chuẩn bị phiên ôn tập…
        </div>
      </div>
    )
  }

  if (pageState === 'error') {
    return (
      <div className="mx-auto w-full max-w-xl">
        <div
          className="text-[var(--color-danger)] dark:text-[var(--color-danger-dark)]"
          role="alert"
        >
          {error}
        </div>
        <div className="mt-6 flex flex-wrap gap-4">
          {scopedDeckId ? (
            <Link to={`/decks/${scopedDeckId}/preview`} className={backLinkClassName}>
              Xem trước deck
            </Link>
          ) : null}
          <Link to="/decks" className={backLinkClassName}>
            Decks
          </Link>
        </div>
      </div>
    )
  }

  if (pageState === 'empty') {
    return (
      <div className="mx-auto w-full max-w-xl">
        {extraMode ? (
          <div className="font-medium text-[var(--color-text)] dark:text-[var(--color-text-dark)]">
            Không còn từ nào để ôn thêm.
          </div>
        ) : (
          <>
            <div className="font-medium text-[var(--color-text)] dark:text-[var(--color-text-dark)]">
              Không có từ nào cần ôn hôm nay.
            </div>
            <div className={`mt-2 text-sm ${mutedTextClassName}`}>
              {reviewMode === 'deck'
                ? 'Deck này chưa có từ nào đến hạn.'
                : 'Quay lại sau khi có từ đến hạn.'}
            </div>
          </>
        )}
        <div className="mt-6 flex flex-wrap gap-4">
          {scopedDeckId ? (
            <Link to={`/decks/${scopedDeckId}`} className={backLinkClassName}>
              Xem deck
            </Link>
          ) : null}
          <Link to="/decks" className={backLinkClassName}>
            Decks
          </Link>
        </div>
      </div>
    )
  }

  if (pageState === 'done') {
    const total = completedCards.length
    const easyCount = completedCards.filter((c) => c.wrongCount === 0).length
    const okCount = completedCards.filter((c) => c.wrongCount === 1).length
    const forgotCount = completedCards.filter((c) => c.wrongCount >= 2).length
    const forgotCards = completedCards.filter((c) => c.wrongCount >= 2)

    const elapsedMs = sessionStartTime ? Date.now() - sessionStartTime : 0
    const elapsedMinutes = Math.floor(elapsedMs / 60000)
    const elapsedSeconds = Math.floor((elapsedMs % 60000) / 1000)
    const elapsedLabel = `${elapsedMinutes}:${elapsedSeconds.toString().padStart(2, '0')}`

    const summaryStats: { label: string; value: number; tone: 'success' | 'danger' | 'plain' }[] =
      [
        { label: 'Nhớ dễ', value: easyCount, tone: easyCount > 0 ? 'success' : 'plain' },
        { label: 'Nhớ', value: okCount, tone: 'plain' },
        { label: 'Quên', value: forgotCount, tone: forgotCount > 0 ? 'danger' : 'plain' },
      ]

    return (
      <div className="mx-auto w-full max-w-xl">
        <h1>Hoàn thành!</h1>
        <div className="font-medium text-[var(--color-text)] dark:text-[var(--color-text-dark)]">
          {remainingDue !== null && remainingDue > 0
            ? `Đã ôn xong ${total} từ trong ${elapsedLabel}.`
            : `Đã ôn xong ${total} từ hôm nay trong ${elapsedLabel}.`}
        </div>
        {remainingDue !== null && remainingDue > 0 ? (
          <div className={`mt-2 text-sm ${mutedTextClassName}`}>
            Còn {remainingDue} từ đến hạn hôm nay.
          </div>
        ) : null}

        {scopedDeckId && enrolledCount > 0 && !extraMode ? (
          <div className={`mt-2 text-sm ${mutedTextClassName}`}>
            Có {enrolledCount} từ mới được thêm vào hôm nay.
          </div>
        ) : null}
        {extraMode ? (
          <p className={`mt-2 text-sm ${mutedTextClassName}`}>
            Phiên này chỉ để luyện tập. Lịch ôn không đổi.
          </p>
        ) : (
          <p className={`mt-2 text-sm ${mutedTextClassName}`}>
            Từ đã ôn sẽ hiện lại khi đến hạn, từ sai thường sớm hơn.
          </p>
        )}

        <div className="mt-8 grid grid-cols-3 gap-x-8 gap-y-6">
          {summaryStats.map((stat) => (
            <div key={stat.label}>
              <div className={`text-xs ${mutedTextClassName}`}>{stat.label}</div>
              <div
                className={
                  stat.tone === 'success'
                    ? 'mt-1 text-xl font-light text-[var(--color-success)] dark:text-[var(--color-success-dark)]'
                    : stat.tone === 'danger'
                      ? 'mt-1 text-xl font-light text-[var(--color-danger)] dark:text-[var(--color-danger-dark)]'
                      : `mt-1 text-xl font-light text-[var(--color-text)] dark:text-[var(--color-text-dark)]`
                }
              >
                {stat.value}
              </div>
            </div>
          ))}
        </div>

        {forgotCards.length > 0 ? (
          <div className="mt-10">
            <h2>Từ cần chú ý</h2>
            <VocabTable
              items={forgotCards.map((forgotCard) => ({
                id: forgotCard.progressId,
                finnish_word: forgotCard.finnishWord,
                translation: forgotCard.translation,
              }))}
              showStatus={false}
              caption="Danh sách từ cần chú ý trong phiên này"
            />
          </div>
        ) : null}

        <div className="mt-10 flex flex-wrap gap-3">
          {remainingDue !== null && remainingDue > 0 ? (
            <Button type="button" variant="primary" onClick={() => void startReview()}>
              Ôn tiếp
            </Button>
          ) : null}
          <Link
            to="/"
            className={
              remainingDue !== null && remainingDue > 0
                ? buttonSecondaryClassName
                : buttonPrimaryClassName
            }
          >
            Về trang chủ
          </Link>
          <Link to="/decks" className={buttonSecondaryClassName}>
            Xem decks
          </Link>
        </div>
      </div>
    )
  }

  if (!card) {
    return (
      <div className="mx-auto w-full max-w-xl">
        <div className={mutedTextClassName} role="status">
          Đang chuẩn bị phiên ôn tập…
        </div>
      </div>
    )
  }

  const canSubmit =
    !feedback &&
    !saving &&
    (askMode === 'type' ? typedAnswer.trim() !== '' : selectedOption !== null)

  const completedCount = completedCards.length
  const sessionTotal = completedCards.length + queue.length
  const hudMinutes = Math.floor(elapsedSec / 60)
  const hudSeconds = String(elapsedSec % 60).padStart(2, '0')
  const hudTime = `${hudMinutes}:${hudSeconds}`
  const showMeaningPrompt = !(askMode === 'mcq' && mcqDirection === 'meaning')
  const feedbackAnswer =
    askMode === 'mcq' && mcqDirection === 'meaning' ? card.translation : card.finnishWord

  return (
    <div className="mx-auto w-full max-w-xl">
      <div className="flex flex-col gap-6">
        <h1 className="sr-only">Ôn tập hôm nay</h1>
        {extraMode ? <div className={extraBadgeClassName}>{EXTRA_MODE_LABEL}</div> : null}

        {sessionTotal > 0 ? (
          <div>
            <div className={`text-xs ${mutedTextClassName}`}>
              {completedCount} / {sessionTotal} từ
            </div>
            <div className={`mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs ${mutedTextClassName}`}>
              <span>
                Câu {questionNumber} / {plannedAttempts}
              </span>
              <span>Đúng {correctAttempts}</span>
              <span>Sai {wrongAttempts}</span>
              <span>{hudTime}</span>
            </div>
            <div
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={sessionTotal}
              aria-valuenow={completedCount}
              aria-label="Tiến độ phiên ôn tập"
              className="mt-2 h-0.5 w-full overflow-hidden rounded-base bg-[var(--color-border)] dark:bg-[var(--color-border-dark)]"
            >
              <div
                className="h-full rounded-base bg-[var(--color-accent)] dark:bg-[var(--color-accent-dark)]"
                style={{ width: `${(completedCount / sessionTotal) * 100}%` }}
              />
            </div>
          </div>
        ) : null}

        <div>
          <div className={`text-xs ${mutedTextClassName}`}>
            {showMeaningPrompt ? 'Nghĩa' : 'Tiếng Phần'}
          </div>
          <div className="mt-1 break-words text-2xl font-medium leading-snug text-[var(--color-text)] dark:text-[var(--color-text-dark)]">
            {showMeaningPrompt ? card.translation : card.finnishWord}
          </div>
        </div>

        <form className="flex flex-col gap-6" onSubmit={(e) => void handleSubmit(e)}>
          {askMode === 'type' ? (
            <Input
              ref={typedInputRef}
              label="Gõ từ tiếng Phần Lan"
              type="text"
              value={typedAnswer}
              onChange={(e) => setTypedAnswer(e.target.value)}
              disabled={Boolean(feedback) || saving}
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              className="!text-base"
            />
          ) : (
            <fieldset
              disabled={Boolean(feedback) || saving}
              className="w-full border-0 p-0 disabled:opacity-60"
            >
              <legend className={`mb-2 block text-xs ${mutedTextClassName}`}>
                {mcqDirection === 'meaning' ? 'Chọn nghĩa' : 'Chọn từ tiếng Phần Lan'}
              </legend>
              <div>
                {mcqOptions.map((option, index) => {
                  const selected = selectedOption === option
                  return (
                    <label
                      key={option}
                      className={
                        selected
                          ? `flex min-h-11 cursor-pointer items-center gap-3 border-b border-l-2 border-[var(--color-border)] border-l-[var(--color-accent)] py-2 pl-2.5 font-medium last:border-b-0 dark:border-[var(--color-border-dark)] dark:border-l-[var(--color-accent-dark)]`
                          : `flex min-h-11 cursor-pointer items-center gap-3 border-b border-l-2 border-[var(--color-border)] border-l-transparent py-2 pl-2.5 last:border-b-0 dark:border-[var(--color-border-dark)]`
                      }
                    >
                      <input
                        type="radio"
                        name="mcq"
                        value={option}
                        checked={selected}
                        onChange={() => setSelectedOption(option)}
                        className="shrink-0 accent-[var(--color-accent)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)] dark:accent-[var(--color-accent-dark)] dark:focus-visible:outline-[var(--color-accent-dark)]"
                      />
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-base border border-[var(--color-border)] text-xs ${mutedTextClassName} dark:border-[var(--color-border-dark)]`}
                      >
                        {String.fromCharCode(65 + index)}
                      </span>
                      <span className="break-words text-base text-[var(--color-text)] dark:text-[var(--color-text-dark)]">
                        {option}
                      </span>
                    </label>
                  )
                })}
              </div>
            </fieldset>
          )}

          {error && !feedback ? (
            <div
              className="text-sm text-[var(--color-danger)] dark:text-[var(--color-danger-dark)]"
              role="alert"
            >
              {error}
            </div>
          ) : null}

          {!feedback ? (
            <div>
              <Button
                type="submit"
                variant="primary"
                disabled={!canSubmit}
                loading={saving}
                className="w-full sm:w-auto"
              >
                {saving ? 'Đang lưu…' : 'Trả lời'}
              </Button>
            </div>
          ) : (
            <div
              className="border-t border-[var(--color-border)] pt-6 dark:border-[var(--color-border-dark)]"
              role="status"
              aria-live="polite"
            >
              <div
                className={
                  feedback.correct
                    ? 'text-lg font-medium text-[var(--color-success)] dark:text-[var(--color-success-dark)]'
                    : 'text-lg font-medium text-[var(--color-danger)] dark:text-[var(--color-danger-dark)]'
                }
              >
                {feedback.correct ? 'Đúng!' : 'Sai.'}
              </div>
              <div className="mt-2 text-base text-[var(--color-text)] dark:text-[var(--color-text-dark)]">
                <span className={mutedTextClassName}>Đáp án: </span>
                <strong>{feedbackAnswer}</strong>
              </div>
              <div className="mt-6">
                <Button
                  type="button"
                  variant="primary"
                  onClick={handleNext}
                  disabled={saving}
                  className="w-full sm:w-auto"
                >
                  Tiếp theo
                </Button>
              </div>
            </div>
          )}

          <div className={`hidden text-xs sm:block ${mutedTextClassName}`} aria-hidden="true">
            {feedback
              ? 'Enter để tiếp tục'
              : askMode === 'type'
                ? 'Enter để trả lời'
                : 'Nhấn A–D để chọn đáp án'}
          </div>
        </form>
      </div>
    </div>
  )
}
