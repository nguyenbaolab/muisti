import { NEW_WORDS_PER_DAY_DEFAULT } from './newWords'
import { DECK_SESSION_LIMIT } from './sessionLimits'
import { m } from '../i18n'

/** Inclusive bounds for decks.active_pool_size. Matches the CHECK in schema.sql. */
export const ACTIVE_POOL_SIZE_MIN = 10
export const ACTIVE_POOL_SIZE_MAX = 30
export const ACTIVE_POOL_SIZE_DEFAULT = 20

export function isValidActivePoolSize(value: number): boolean {
  return (
    Number.isInteger(value) &&
    value >= ACTIVE_POOL_SIZE_MIN &&
    value <= ACTIVE_POOL_SIZE_MAX
  )
}

/** Parse a draft field. Empty, non-integer, and out-of-range values return null. */
export function parseActivePoolSizeDraft(draft: string): number | null {
  const trimmed = draft.trim()
  if (trimmed === '' || !/^-?\d+$/.test(trimmed)) return null
  const value = Number(trimmed)
  return isValidActivePoolSize(value) ? value : null
}

export function activePoolSizeRangeMessage(): string {
  return m().deck.poolRange(ACTIVE_POOL_SIZE_MIN, ACTIVE_POOL_SIZE_MAX)
}

/** Shown next to the active-pool-size control. Keep this copy exact. */
export function deckStartReviewPoolHint(): string {
  return m().deck.startHint(DECK_SESSION_LIMIT, NEW_WORDS_PER_DAY_DEFAULT)
}
