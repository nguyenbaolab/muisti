import { useState } from 'react'
import {
  dailyNewWordsMessage,
  NEW_WORDS_PER_DAY_CHOICES,
  newWordsOverPoolMessage,
  saveDailyNewWords,
  type DailyNewWords,
} from '../lib/dailyNewWords'
import { createLatestWinsSave } from '../lib/latestWinsSave'
import { supabase } from '../lib/supabase'
import { m, useMessage } from '../i18n'

type DailyNewWordsControlProps = {
  deckId: string
  deckName: string
  userId: string
  value: DailyNewWords
  /** decks.active_pool_size, which can hold new words back. */
  poolSize: number
  /** Called only when a number has reached the database. */
  onSaved: (next: DailyNewWords) => void
}

/** «Số từ mới mỗi ngày»: the signed-in user's own number for one deck, saved on change. */
export function DailyNewWordsControl({
  deckId,
  deckName,
  userId,
  value,
  poolSize,
  onSaved,
}: DailyNewWordsControlProps) {
  const [draft, setDraft] = useState(value.next)
  const [error, setError] = useMessage()
  const [justSaved, setJustSaved] = useState(false)
  // One saver for the life of the control, so quick changes reach the database in order.
  const [{ saver, latest }] = useState(() => {
    const latest = { value }
    const saver = createLatestWinsSave<number>(async (words) => {
      const result = await saveDailyNewWords(supabase, { userId, deckId, words })
      if (result.error === null) latest.value = result.saved
      return result
    })
    saver.setLastSaved(value.next)
    return { saver, latest }
  })

  async function handleChange(words: number) {
    setDraft(words)
    setError(null)
    setJustSaved(false)
    const result = await saver.request(words)
    if (result.error) {
      setDraft(latest.value.next)
      const kept = latest.value.next
      setError(() => m().newWords.stillKept(result.error!, kept))
    } else {
      setDraft(result.applied ?? latest.value.next)
      setJustSaved(true)
    }
    // Unchanged means nothing has been saved, so the deck still has no number of its own.
    if (latest.value !== value) onSaved(latest.value)
  }

  const inputId = `deck-new-words-${deckId}`
  const changes = value.today !== value.next
  const muted = 'text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]'

  return (
    <div className="flex min-w-0 flex-col items-stretch gap-1">
      <label htmlFor={inputId} className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-sm ${muted}`}>
        <span>{m().newWords.label}</span>
        <select
          id={inputId}
          value={draft}
          aria-label={m().newWords.labelFor(deckName)}
          onChange={(event) => void handleChange(Number(event.target.value))}
          className="w-16 rounded-base border border-[var(--color-border)] bg-[var(--color-surface)] px-2 py-1 text-sm text-[var(--color-text)] outline-none focus:border-[var(--color-accent)] dark:border-[var(--color-border-dark)] dark:bg-[var(--color-surface-dark)] dark:text-[var(--color-text-dark)]"
        >
          {NEW_WORDS_PER_DAY_CHOICES.map((choice) => (
            <option key={choice} value={choice}>
              {choice}
            </option>
          ))}
        </select>
      </label>
      {/* Always present, so screen readers announce what appears in it. */}
      <p role="status" className={`max-w-xs text-xs ${muted}`}>
        {changes || justSaved ? dailyNewWordsMessage(value) : ''}
      </p>
      {value.next > poolSize ? (
        <p className={`max-w-xs text-xs ${muted}`}>
          {newWordsOverPoolMessage(value.next, poolSize)}
        </p>
      ) : null}
      {error ? (
        <p
          role="alert"
          className="max-w-xs text-xs text-[var(--color-danger)] dark:text-[var(--color-danger-dark)]"
        >
          {error}
        </p>
      ) : null}
    </div>
  )
}
