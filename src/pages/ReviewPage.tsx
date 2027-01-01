import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useMatch, useParams } from 'react-router-dom'
import { Button, buttonPrimaryClassName, buttonSecondaryClassName } from '../components/Button'
import { Input } from '../components/Input'
import { backLinkClassName } from '../components/linkClasses'
import { VocabTable } from '../components/VocabTable'
import { enrollNewWords } from '../lib/enrollNewWords'
import { DAILY_NEW_WORDS_UNREAD_NOTICE, newWordBlockMessage } from '../lib/dailyNewWords'
import { deckSessionRows } from '../lib/deckSession'
import { newWordDays, type NewWordBlock } from '../lib/newWords'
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
import { GRADUATED_INTERVAL_DAYS } from '../lib/wordLevels'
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
const EXTRA_MODE_LABEL = 'Ôn thêm, không tính vào lịch'

const mutedTextClassName =
  'text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]'

/** The forms the learner used last. A session that adds no new words can start with them
 * without asking; a deck session still waits for the start button. */
const FORMS_KEY = 'muisti-review-forms'
const ALL_FORMS: Form[] = ['type', 'mcq_meaning', 'mcq_word']

const FORM_LABELS: Record<Form, { label: string; hint: string }> = {
  type: { label: 'Gõ chữ', hint: 'Hiện nghĩa → gõ từ Phần' },
  mcq_meaning: { label: 'Trắc nghiệm chọn nghĩa', hint: 'Hiện từ Phần → chọn nghĩa' },
  mcq_word: { label: 'Trắc nghiệm chọn từ', hint: 'Hiện nghĩa → chọn từ Phần' },
}

function readSavedForms(): Form[] | null {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(FORMS_KEY) ?? 'null')
    if (!Array.isArray(saved)) return null
    const forms = ALL_FORMS.filter((form) => saved.includes(form))
    return forms.length > 0 ? forms : null
  } catch {
    return null
  }
}

function saveForms(forms: Form[]) {
  try {
    window.localStorage.setItem(FORMS_KEY, JSON.stringify(forms))
  } catch {
    // Storage blocked: the learner is asked again next time.
  }
}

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

export function ReviewPage() {
  const { deckId } = useParams<{ deckId?: string }>()
  const scopedDeckId = deckId?.trim() || null
  const extraMode = useMatch('/review/:deckId/extra') !== null
  // A new session for each address, so moving between them never keeps the old one.
  return (
    <ReviewSessionView
      key={`${scopedDeckId ?? ''}:${extraMode}`}
      scopedDeckId={scopedDeckId}
      extraMode={extraMode}
    />
  )
}

function ReviewSessionView({
  scopedDeckId,
  extraMode,
}: {
  scopedDeckId: string | null
  extraMode: boolean
}) {
  const reviewMode: 'mix' | 'deck' = scopedDeckId ? 'deck' : 'mix'

  const [savedForms] = useState(readSavedForms)
  // A deck session adds today's new words, which only a click may do.
  const addsNewWords = reviewMode === 'deck' && !extraMode
  const autoStart = savedForms !== null && !addsNewWords
  const [pageState, setPageState] = useState<PageState>(autoStart ? 'loading' : 'setup')
  const [enabledForms, setEnabledForms] = useState<Form[]>(savedForms ?? ALL_FORMS)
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
  const [newWordsBlocked, setNewWordsBlocked] = useState<NewWordBlock | null>(null)
  const [remainingDue, setRemainingDue] = useState<number | null>(null)
  const [limitUnread, setLimitUnread] = useState(false)
  const [deckName, setDeckName] = useState<string | null>(null)
  const [ownerChecked, setOwnerChecked] = useState(() => !scopedDeckId)
  const [initialSessionSize, setInitialSessionSize] = useState(0)
  const [correctAttempts, setCorrectAttempts] = useState(0)
  const [wrongAttempts, setWrongAttempts] = useState(0)
  const [plannedAttempts, setPlannedAttempts] = useState(0)
  const [elapsedSec, setElapsedSec] = useState(0)
  const [questionNumber, setQuestionNumber] = useState(0)
  const typedInputRef = useRef<HTMLInputElement | null>(null)
  const autoStartedRef = useRef(false)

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

  function toggleForm(form: Form, on: boolean) {
    setEnabledForms(ALL_FORMS.filter((f) => (f === form ? on : enabledForms.includes(f))))
  }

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

    saveForms(enabledForms)
    setPageState('loading')
    setSessionStartTime(Date.now())
    setCompletedCards([])
    setEnrolledCount(0)
    setNewWordsBlocked(null)
    setRemainingDue(null)
    setLimitUnread(false)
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
      const enroll = await enrollNewWords(supabase, {
        userId: user.id,
        deckId: scopedDeckId,
        todayIso: today,
      })
      if (enroll.fatalError) {
        setError(enroll.fatalError)
        setPageState('setup')
        return
      }
      setEnrolledCount(enroll.enrolledCount)
      setNewWordsBlocked(enroll.block ?? null)
      setLimitUnread(enroll.limitUnread ?? false)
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
        .lt('interval_days', GRADUATED_INTERVAL_DAYS)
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

    // A deck session keeps places for today's new words, which are the last by due date.
    const newWordQuery =
      scopedDeckId && !extraMode
        ? supabase
            .from('user_vocab_progress')
            .select('id, vocab_item_id, ease_factor, interval_days, review_count, vocab_items!inner(*)')
            .eq('user_id', user.id)
            .eq('vocab_items.deck_id', scopedDeckId)
            .eq('review_count', 0)
            .gte('due_date', newWordDays(new Date()).dayStartLocalDate)
            .lte('due_date', today)
            .order('due_date', { ascending: true })
            .order('id', { ascending: true })
            .limit(DECK_SESSION_LIMIT)
        : null

    let vocabQuery = supabase.from('vocab_items').select('finnish_word, translation')
    if (scopedDeckId) {
      vocabQuery = vocabQuery.eq('deck_id', scopedDeckId)
    }

    const [progressResult, vocabResult, newWordResult] = await Promise.all([
      progressQuery,
      vocabQuery,
      newWordQuery,
    ])

    const progressError = progressResult.error ?? newWordResult?.error
    if (progressError) {
      console.error(progressError)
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

    const dueRows = (progressResult.data ?? []) as ProgressJoinRow[]
    const rows = newWordResult
      ? deckSessionRows((newWordResult.data ?? []) as ProgressJoinRow[], dueRows, DECK_SESSION_LIMIT)
      : dueRows
    const items = rows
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

  async function gradeAnswer(card: SessionCard, correct: boolean) {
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

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const card = queue[0]
    if (!card || feedback || saving) return
    if (askMode !== 'type' || typedAnswer.trim() === '') return
    await gradeAnswer(card, normalizeAnswer(typedAnswer) === normalizeAnswer(card.finnishWord))
  }

  /** Tapping an option is the answer; there is no second button. */
  async function submitMcqChoice(chosen: string) {
    const card = queue[0]
    if (!card || feedback || saving) return
    setSelectedOption(chosen)
    setError(null)
    const correctValue = mcqDirection === 'meaning' ? card.translation : card.finnishWord
    await gradeAnswer(card, chosen === correctValue)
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

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (pageState !== 'reviewing') return

      if (feedback) {
        // Enter on the form choice opens or ticks it; it must not skip the answer.
        const onControl = (event.target as Element | null)?.closest?.('summary, input[type="checkbox"], a')
        if (event.key === 'Enter' && !onControl) {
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
          void submitMcqChoice(mcqOptions[index])
        }
      }
    }

    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [pageState, feedback, askMode, mcqDirection, mcqOptions, saving, queue, handleNext, submitMcqChoice])

  // A returning learner goes straight into a session that adds nothing, with the forms used
  // last. The ref keeps a repeated effect from starting it twice.
  useEffect(() => {
    if (!autoStart || autoStartedRef.current) return
    autoStartedRef.current = true
    void startReview()
    // Once on arrival only, so the start function is deliberately not a dependency.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [])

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

  /** Words were not added this time. `retry` starts the session again, so only offer it when
   * nothing has been answered in the running one. */
  const unreadNotice = (retry: boolean) =>
    limitUnread ? (
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="text-sm text-[var(--color-danger)] dark:text-[var(--color-danger-dark)]" role="alert">
          {DAILY_NEW_WORDS_UNREAD_NOTICE}
        </p>
        {retry ? (
          <Button type="button" variant="secondary" onClick={() => void startReview()}>
            Thử lại
          </Button>
        ) : null}
      </div>
    ) : null

  const formChoices = (keepOne: boolean) => (
    <div className="flex flex-col gap-3">
      {ALL_FORMS.map((form) => {
        const checked = enabledForms.includes(form)
        return (
          <label key={form} className="flex cursor-pointer items-start gap-2.5">
            <input
              type="checkbox"
              checked={checked}
              disabled={keepOne && checked && enabledForms.length === 1}
              onChange={(e) => {
                toggleForm(form, e.target.checked)
                if (keepOne) {
                  saveForms(
                    ALL_FORMS.filter((f) => (f === form ? e.target.checked : enabledForms.includes(f))),
                  )
                }
              }}
              className={checkboxClassName}
            />
            <span>
              <span className="block text-sm font-medium text-[var(--color-text)] dark:text-[var(--color-text-dark)]">
                {FORM_LABELS[form].label}
              </span>
              <span className={`mt-0.5 block text-xs ${mutedTextClassName}`}>
                {FORM_LABELS[form].hint}
              </span>
            </span>
          </label>
        )
      })}
    </div>
  )

  const mixNote = (
    <p className={`text-sm ${mutedTextClassName}`}>
      Chỉ ôn từ đến hạn, không thêm từ mới.{' '}
      <Link
        to="/decks"
        className="inline-flex min-h-[44px] items-center text-[var(--color-accent)] dark:text-[var(--color-accent-dark)]"
      >
        Chọn deck để học từ mới
      </Link>
    </p>
  )

  const title = reviewMode === 'mix' ? 'Ôn từ đến hạn' : 'Ôn tập hôm nay'

  if (pageState === 'setup') {
    const scopeLine =
      reviewMode === 'deck'
        ? deckName
          ? `Deck: ${deckName}`
          : 'Đang kiểm tra deck…'
        : 'Tất cả từ đang đến hạn'

    return (
      <div className="mx-auto w-full max-w-xl">
        <h1>{title}</h1>
        {extraMode ? <div className={`mt-2 ${extraBadgeClassName}`}>{EXTRA_MODE_LABEL}</div> : null}
        <div className={`${extraMode ? 'mt-2 ' : ''}wrap-anywhere ${mutedTextClassName}`}>{scopeLine}</div>
        {reviewMode === 'mix' ? <div className="mt-2">{mixNote}</div> : null}

        <fieldset className="mt-6 w-full border-0 p-0">
          <legend className={`mb-2 block text-xs ${mutedTextClassName}`}>Hình thức hỏi</legend>
          {formChoices(false)}
        </fieldset>

        <details className="mt-3 text-sm">
          <summary className={`cursor-pointer ${mutedTextClassName}`}>Phiên ôn hoạt động thế nào?</summary>
          <div className={`mt-2 space-y-2 ${mutedTextClassName}`}>
            <p>
              {extraMode
                ? 'Luyện các từ đang học chưa đến hạn. Kết quả không ghi vào lịch ôn.'
                : scopedDeckId
                  ? `Ôn các từ đến hạn của deck này (tối đa ${DECK_SESSION_LIMIT} từ mỗi phiên) và tự thêm từ mới khi còn chỗ (sau đợt đầu, tối đa bằng số từ mới mỗi ngày của deck).`
                  : `Chỉ ôn các từ đến hạn trong mọi deck (tối đa ${MIX_SESSION_LIMIT} từ mỗi phiên), không thêm từ mới. Muốn học từ mới, hãy vào một deck.`}
            </p>
            <p>Gõ chữ được ưu tiên khoảng 2× mỗi loại trắc nghiệm.</p>
            <p>
              {addsNewWords
                ? 'Lần sau app nhớ hình thức đã chọn; đổi được ngay trong phiên.'
                : 'Lần sau app vào thẳng phiên ôn; đổi hình thức hỏi ngay trong phiên.'}
            </p>
            <p className="hidden sm:block" aria-hidden="true">
              Gõ chữ: Enter để trả lời. Trắc nghiệm: nhấn A, B, C hoặc D.
            </p>
          </div>
        </details>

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
                : 'Quay lại sau khi có từ đến hạn. Muốn học từ mới, hãy vào một deck.'}
            </div>
            {newWordsBlocked ? (
              <div className={`mt-2 text-sm ${mutedTextClassName}`}>
                {newWordBlockMessage(newWordsBlocked, 'session')}
              </div>
            ) : null}
            {unreadNotice(true)}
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
        {newWordsBlocked && !extraMode ? (
          <div className={`mt-2 text-sm ${mutedTextClassName}`}>
            {newWordBlockMessage(newWordsBlocked, 'session')}
          </div>
        ) : null}
        {unreadNotice(true)}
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

  const canSubmit = !feedback && !saving && typedAnswer.trim() !== ''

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
        <h1 className="sr-only">{title}</h1>
        {reviewMode === 'mix' ? mixNote : null}
        {deckName ? <p className={`wrap-anywhere text-sm ${mutedTextClassName}`}>Deck: {deckName}</p> : null}
        {extraMode ? <div className={extraBadgeClassName}>{EXTRA_MODE_LABEL}</div> : null}
        {unreadNotice(questionNumber === 1 && !feedback && !saving)}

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
            <fieldset className="w-full border-0 p-0">
              <legend className={`mb-2 block text-xs ${mutedTextClassName}`}>
                {mcqDirection === 'meaning' ? 'Chọn nghĩa' : 'Chọn từ tiếng Phần Lan'}
              </legend>
              <div>
                {mcqOptions.map((option, index) => {
                  const mark = !feedback
                    ? null
                    : option === (mcqDirection === 'meaning' ? card.translation : card.finnishWord)
                      ? 'right'
                      : option === selectedOption
                        ? 'wrong'
                        : null
                  return (
                    <button
                      key={`${questionNumber}-${index}-${option}`}
                      type="button"
                      disabled={Boolean(feedback) || saving}
                      aria-pressed={selectedOption === option}
                      onClick={() => void submitMcqChoice(option)}
                      className={`flex min-h-11 w-full items-center gap-3 border-b border-l-2 border-[var(--color-border)] py-2 pl-2.5 text-left last:border-b-0 enabled:cursor-pointer enabled:hover:bg-[var(--color-surface)] dark:border-[var(--color-border-dark)] dark:enabled:hover:bg-[var(--color-surface-dark)] ${
                        selectedOption === option
                          ? 'border-l-[var(--color-accent)] font-medium dark:border-l-[var(--color-accent-dark)]'
                          : 'border-l-transparent'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-base border border-[var(--color-border)] text-xs ${mutedTextClassName} dark:border-[var(--color-border-dark)]`}
                      >
                        {String.fromCharCode(65 + index)}
                      </span>
                      <span className="min-w-0 flex-1 wrap-anywhere text-base text-[var(--color-text)] dark:text-[var(--color-text-dark)]">
                        {option}
                      </span>
                      {mark === 'right' ? (
                        <span className="shrink-0 text-xs text-[var(--color-success)] dark:text-[var(--color-success-dark)]">
                          ✓ Đáp án đúng
                        </span>
                      ) : mark === 'wrong' ? (
                        <span className="shrink-0 text-xs text-[var(--color-danger)] dark:text-[var(--color-danger-dark)]">
                          ✗ Bạn chọn
                        </span>
                      ) : null}
                    </button>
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
            askMode === 'type' ? (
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
            ) : saving ? (
              <p className={`text-sm ${mutedTextClassName}`} role="status">
                Đang lưu…
              </p>
            ) : null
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

        <details className="text-sm">
          <summary className={`cursor-pointer ${mutedTextClassName}`}>Đổi hình thức hỏi</summary>
          <fieldset className="mt-2 w-full border-0 p-0">
            <legend className={`mb-2 block text-xs ${mutedTextClassName}`}>Áp dụng từ câu sau</legend>
            {formChoices(true)}
          </fieldset>
        </details>
      </div>
    </div>
  )
}
