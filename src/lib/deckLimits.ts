import { NEW_WORDS_PER_DAY_DEFAULT } from './newWords'
import { DECK_SESSION_LIMIT } from './sessionLimits'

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
  return `Nhập số nguyên từ ${ACTIVE_POOL_SIZE_MIN} đến ${ACTIVE_POOL_SIZE_MAX}.`
}

/** Shown next to the active-pool-size control. Keep this copy exact. */
export const DECK_START_REVIEW_POOL_HINT =
  `Bắt đầu ôn tập sẽ ôn các từ đến hạn (tối đa ${DECK_SESSION_LIMIT} từ mỗi phiên) và thêm từ mới khi còn chỗ. Sau đợt đầu, mỗi ngày thêm tối đa bằng «Số từ mới mỗi ngày» của deck (mặc định ${NEW_WORDS_PER_DAY_DEFAULT}).`
