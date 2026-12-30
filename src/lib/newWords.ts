import { helsinkiIsoDate } from './helsinkiDate'

/*
 * When new words are added to a deck. Used by the review session (enrollNewWords), the
 * forecast on the home page and the simulation script, so all three follow the same rule.
 *
 * The three numbers are starting values, not measured ones. The daily cap is 7 rather than 10
 * so that a learner who skips days and then clears everything stays at about 60 words a day.
 */

/** A started word holds one of the deck's active-pool slots while its interval is below this. */
export const NEW_WORD_SLOT_INTERVAL_DAYS = 7

/** After a deck's first batch: at most this many new words per deck per Helsinki day. */
export const MAX_NEW_WORDS_PER_DAY = 7

/** No new words while more than this many words of the deck are due and not yet reviewed. */
export const NEW_WORD_DUE_BACKLOG_LIMIT = 20

export type NewWordCounts = {
  /** decks.active_pool_size */
  poolSize: number
  /** Words of the deck that have a progress row. */
  startedCount: number
  /** Started words with interval_days < NEW_WORD_SLOT_INTERVAL_DAYS. */
  slotCount: number
  /** Started words that are due (due_date <= today). */
  dueCount: number
  /** Words that already count against today's allowance. */
  newToday: number
}

/**
 * How many new words may be added now. A deck with no progress yet gets its first batch,
 * which fills the whole pool and is not limited by the daily cap.
 */
export function planNewWords(counts: NewWordCounts): number {
  if (counts.startedCount === 0) return counts.poolSize
  if (counts.dueCount > NEW_WORD_DUE_BACKLOG_LIMIT) return 0
  const freeSlots = counts.poolSize - counts.slotCount
  const leftToday = MAX_NEW_WORDS_PER_DAY - counts.newToday
  return Math.max(0, Math.min(freeSlots, leftToday))
}

export type NewWordProgressRow = {
  interval_days: number
  due_date: string
  review_count: number
  last_reviewed_at: string | null
}

export type NewWordDays = {
  /** Device calendar date, the one due_date is written and compared with. */
  localToday: string
  /** Europe/Helsinki calendar date, the one the daily cap is counted in. */
  helsinkiToday: string
}

/**
 * user_vocab_progress has no creation time, so "new today" is derived from what is there:
 * - never reviewed, and enrolled today (enrolling sets due_date to the device date), or
 * - reviewed exactly once, and that review was today in Helsinki.
 * A word enrolled on an earlier day and first reviewed today counts for today. The earlier of
 * the two dates is used for unreviewed rows, so a device outside Finland cannot exceed the cap.
 */
export function isNewToday(row: NewWordProgressRow, days: NewWordDays): boolean {
  if (row.review_count === 0) {
    const earliestToday =
      days.localToday < days.helsinkiToday ? days.localToday : days.helsinkiToday
    return row.due_date >= earliestToday
  }
  if (row.review_count !== 1 || !row.last_reviewed_at) return false
  return helsinkiIsoDate(new Date(row.last_reviewed_at)) === days.helsinkiToday
}

/** planNewWords for the progress rows of one user in one deck. */
export function newWordsToAdd(
  rows: NewWordProgressRow[],
  options: NewWordDays & { poolSize: number },
): number {
  return planNewWords({
    poolSize: options.poolSize,
    startedCount: rows.length,
    slotCount: rows.filter((row) => row.interval_days < NEW_WORD_SLOT_INTERVAL_DAYS).length,
    dueCount: rows.filter((row) => row.due_date <= options.localToday).length,
    newToday: rows.filter((row) => isNewToday(row, options)).length,
  })
}
