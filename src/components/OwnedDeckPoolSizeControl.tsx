import { useEffect, useRef, useState } from 'react'
import {
  ACTIVE_POOL_SIZE_MAX,
  ACTIVE_POOL_SIZE_MIN,
  activePoolSizeRangeMessage,
  parseActivePoolSizeDraft,
} from '../lib/deckLimits'
import { createLatestWinsSave } from '../lib/latestWinsSave'
import { shouldSavePoolSizeOnChange } from '../lib/poolSizeEdit'
import { supabase } from '../lib/supabase'
import { updateDeckActivePoolSize } from '../lib/updateDeckActivePoolSize'
import { m, useMessage } from '../i18n'

type OwnedDeckPoolSizeControlProps = {
  deckId: string
  deckName: string
  ownerId: string
  value: number
  onSaved: (next: number) => void
}

export function OwnedDeckPoolSizeControl({
  deckId,
  deckName,
  ownerId,
  value,
  onSaved,
}: OwnedDeckPoolSizeControlProps) {
  const [draft, setDraft] = useState(String(value))
  const [error, setError] = useMessage()
  const onSavedRef = useRef(onSaved)
  const saverRef = useRef<ReturnType<typeof createLatestWinsSave<number>> | null>(null)
  const initialValueRef = useRef(value)

  useEffect(() => {
    onSavedRef.current = onSaved
  }, [onSaved])

  function getSaver() {
    if (!saverRef.current) {
      const saver = createLatestWinsSave<number>(async (next) => {
        const result = await updateDeckActivePoolSize(supabase, {
          deckId,
          ownerId,
          activePoolSize: next,
        })
        if (!result.error) {
          onSavedRef.current(next)
        }
        return result
      })
      saver.setLastSaved(initialValueRef.current)
      saverRef.current = saver
    }
    return saverRef.current
  }

  async function persist(next: number) {
    const saver = getSaver()
    setError(null)
    const result = await saver.request(next)
    if (result.error) {
      const reverted = result.applied ?? value
      setDraft(String(reverted))
      setError(() => result.error!)
      return
    }
    if (result.applied !== undefined) {
      setDraft((current) => {
        const parsed = parseActivePoolSizeDraft(current)
        if (parsed === null) return current
        return String(result.applied)
      })
    }
  }

  function revertInvalidDraft() {
    const reverted = getSaver().getLastSaved() ?? value
    setDraft(String(reverted))
    setError(activePoolSizeRangeMessage)
  }

  function commitDraft(nextDraft: string) {
    const parsed = parseActivePoolSizeDraft(nextDraft)
    if (parsed === null) {
      revertInvalidDraft()
      return
    }
    setDraft(String(parsed))
    void persist(parsed)
  }

  function handleChange(nextDraft: string) {
    const previousDraft = draft
    setDraft(nextDraft)
    setError(null)
    if (!shouldSavePoolSizeOnChange(previousDraft, nextDraft)) return
    const parsed = parseActivePoolSizeDraft(nextDraft)
    if (parsed === null) return
    void persist(parsed)
  }

  function handleBlur() {
    commitDraft(draft)
  }

  const inputId = `deck-pool-${deckId}`

  return (
    <div className="flex min-w-0 flex-col items-stretch gap-1">
      <label
        htmlFor={inputId}
        className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]"
      >
        <span>{m().deck.poolSize}</span>
        <input
          id={inputId}
          type="number"
          min={ACTIVE_POOL_SIZE_MIN}
          max={ACTIVE_POOL_SIZE_MAX}
          step={1}
          inputMode="numeric"
          value={draft}
          aria-label={m().deck.poolSizeFor(deckName)}
          aria-invalid={error ? true : undefined}
          onChange={(event) => handleChange(event.target.value)}
          onBlur={handleBlur}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.currentTarget.blur()
            }
          }}
          className="w-14 rounded-base border border-[var(--color-border)] bg-[var(--color-surface)] px-2 py-1 text-sm text-[var(--color-text)] outline-none focus:border-[var(--color-accent)] dark:border-[var(--color-border-dark)] dark:bg-[var(--color-surface-dark)] dark:text-[var(--color-text-dark)]"
        />
      </label>
      {error ? (
        <p
          role="alert"
          className="text-xs text-[var(--color-danger)] dark:text-[var(--color-danger-dark)]"
        >
          {error}
        </p>
      ) : null}
    </div>
  )
}
