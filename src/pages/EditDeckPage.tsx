import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Button } from '../components/Button'
import { DeckForm } from '../components/DeckForm'
import { backLinkBlockClassName } from '../components/linkClasses'
import {
  DEFAULT_DAILY_NEW_WORDS,
  dailyNewWordsMessage,
  loadDailyNewWords,
  saveDailyNewWords,
  type DailyNewWords,
} from '../lib/dailyNewWords'
import { supabase } from '../lib/supabase'
import type { Deck } from '../types/database'

type PageStatus = 'loading' | 'notfound' | 'forbidden' | 'ready'

/** Null when it cannot be read: the form then shows no number rather than a wrong one. */
async function readDailyNewWords(deckId: string): Promise<DailyNewWords | null> {
  const { limits, error } = await loadDailyNewWords(supabase)
  if (error) {
    console.error('EditDeckPage: daily new words', error)
    return null
  }
  return limits.get(deckId) ?? DEFAULT_DAILY_NEW_WORDS
}

export function EditDeckPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()

  const [status, setStatus] = useState<PageStatus>('loading')
  const [loadError, setLoadError] = useState<string | null>(null)
  const [userId, setUserId] = useState<string | null>(null)

  const [name, setName] = useState('')
  const [meaningLanguage, setMeaningLanguage] = useState<Deck['meaning_language']>('vi')
  const [description, setDescription] = useState('')
  const [visibility, setVisibility] = useState<Deck['visibility']>('private')
  const [activePoolSize, setActivePoolSize] = useState(20)
  const [savedNewWords, setSavedNewWords] = useState<DailyNewWords | null>(null)
  const [newWordsPerDay, setNewWordsPerDay] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  const poolSizeValid =
    Number.isInteger(activePoolSize) && activePoolSize >= 10 && activePoolSize <= 30

  const canSave = name.trim() !== '' && poolSizeValid && !saving

  useEffect(() => {
    let cancelled = false

    async function loadDeck() {
      if (!id) {
        if (!cancelled) setStatus('notfound')
        return
      }

      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (!user) {
        if (!cancelled) {
          setLoadError('Không có phiên đăng nhập.')
          setStatus('notfound')
        }
        return
      }

      const { data, error } = await supabase.from('decks').select('*').eq('id', id).single()

      if (cancelled) return

      if (error || !data) {
        setStatus('notfound')
        return
      }

      const deck = data as Deck
      if (deck.owner_id !== user.id) {
        setStatus('forbidden')
        return
      }

      const daily = await readDailyNewWords(id)
      if (cancelled) return

      setSavedNewWords(daily)
      setNewWordsPerDay(daily?.next ?? null)
      setUserId(user.id)
      setName(deck.name)
      setMeaningLanguage(deck.meaning_language)
      setDescription(deck.description ?? '')
      setVisibility(deck.visibility)
      setActivePoolSize(deck.active_pool_size)
      setStatus('ready')
    }

    void loadDeck()
    return () => {
      cancelled = true
    }
  }, [id])

  async function reloadNewWords() {
    if (!id) return
    const daily = await readDailyNewWords(id)
    setSavedNewWords(daily)
    setNewWordsPerDay(daily?.next ?? null)
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canSave || !id || !userId) return

    setSaving(true)
    setSaveError(null)

    const trimmedName = name.trim()
    const trimmedDescription = description.trim()

    const { error } = await supabase
      .from('decks')
      .update({
        name: trimmedName,
        meaning_language: meaningLanguage,
        description: trimmedDescription === '' ? null : trimmedDescription,
        visibility,
        active_pool_size: activePoolSize,
      })
      .eq('id', id)

    if (error) {
      console.error(error)
      setSaveError('Không lưu được thay đổi. Thử lại sau.')
      setSaving(false)
      return
    }

    // Only a changed number is sent, so saving other fields never touches it.
    if (savedNewWords && newWordsPerDay !== null && newWordsPerDay !== savedNewWords.next) {
      const result = await saveDailyNewWords(supabase, {
        userId,
        deckId: id,
        words: newWordsPerDay,
      })
      if (result.error !== null) {
        setSaveError(
          `Đã lưu các thay đổi khác của deck, nhưng không lưu được số từ mới mỗi ngày (vẫn là ${savedNewWords.next}). Bấm Lưu để thử lại.`,
        )
        setSaving(false)
        return
      }
    }

    navigate('/decks', { replace: true, state: { success: `Đã cập nhật deck «${trimmedName}».` } })
  }

  // Shown while tomorrow's number differs from today's, counting a choice not saved yet.
  const unsaved = savedNewWords !== null && newWordsPerDay !== savedNewWords.next
  const pendingChange =
    savedNewWords && newWordsPerDay !== null && (unsaved || newWordsPerDay !== savedNewWords.today)
      ? dailyNewWordsMessage({ today: savedNewWords.today, next: newWordsPerDay })
      : ''

  if (status === 'loading') {
    return (
      <p className="text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]">Đang tải...</p>
    )
  }

  if (status === 'notfound') {
    return (
      <div>
        <p>
          <Link to="/decks" className={backLinkBlockClassName}>
            ← Decks
          </Link>
        </p>
        <h1>Sửa deck</h1>
        <p className="text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]">
          {loadError ?? 'Không tìm thấy deck.'}
        </p>
      </div>
    )
  }

  if (status === 'forbidden') {
    return (
      <div>
        <p>
          <Link to="/decks" className={backLinkBlockClassName}>
            ← Decks
          </Link>
        </p>
        <h1>Sửa deck</h1>
        <p className="text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]">
          Bạn không có quyền sửa deck này.
        </p>
      </div>
    )
  }

  return (
    <div>
      <p>
        <Link to="/decks" className={backLinkBlockClassName}>
          ← Decks
        </Link>
      </p>
      <h1>Sửa deck</h1>

      <form className="mt-6" onSubmit={(e) => void handleSave(e)}>
        <DeckForm
          values={{
            name,
            meaningLanguage,
            description,
            visibility,
            activePoolSize,
            newWordsPerDay,
          }}
          onNameChange={setName}
          onMeaningLanguageChange={setMeaningLanguage}
          onDescriptionChange={setDescription}
          onVisibilityChange={setVisibility}
          onActivePoolSizeChange={setActivePoolSize}
          onNewWordsPerDayChange={setNewWordsPerDay}
          newWordsHint={[
            'Chỉ của riêng bạn. Số mới áp dụng từ ngày mai (giờ Phần Lan).',
            pendingChange,
            unsaved ? 'Chưa lưu: bấm Lưu để áp dụng.' : '',
          ]
            .join(' ')
            .trim()}
          onReloadNewWords={() => void reloadNewWords()}
          poolSizeValid={poolSizeValid}
          showEditPoolHint
          disabled={saving}
        />

        {saveError ? (
          <p role="alert" className="mt-6 text-sm text-[var(--color-danger)] dark:text-[var(--color-danger-dark)]">
            {saveError}
          </p>
        ) : null}

        <div className="mt-8 flex flex-wrap gap-2">
          <Button type="submit" variant="primary" loading={saving} disabled={!canSave}>
            {saving ? 'Đang lưu…' : 'Lưu'}
          </Button>
          <Button type="button" variant="secondary" disabled={saving} onClick={() => navigate('/decks')}>
            Hủy
          </Button>
        </div>
      </form>
    </div>
  )
}
