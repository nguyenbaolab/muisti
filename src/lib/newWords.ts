import { helsinkiDayStart, helsinkiIsoDate } from './helsinkiDate'

/*
 * When new words are added to a deck. Used by the review session (enrollNewWords), the
 * forecast on the home page and the simulation script, so all three follow the same rule.
 *
 * The numbers are starting values, not measured ones. The default daily cap is 7 rather than 10
 * so that a learner who skips days and then clears everything stays at about 60 words a day.
 * Each learner can change the cap for each of their decks (dailyNewWords.ts).
 */

/** A started word holds one of the deck's active-pool slots while its interval is below this. */
export const NEW_WORD_SLOT_INTERVAL_DAYS = 7

/**
 * After a deck's first batch: at most this many new words per deck per Helsinki day, unless the
 * learner chose another number between MIN and MAX. Matches the CHECK in schema.sql.
 */
export const NEW_WORDS_PER_DAY_DEFAULT = 7
export const NEW_WORDS_PER_DAY_MIN = 1
export const NEW_WORDS_PER_DAY_MAX = 20

/** No new words while more than this many words of the deck are due and not yet reviewed. */
export const NEW_WORD_DUE_BACKLOG_LIMIT = 30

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
  /** The daily cap in force today. */
  perDay: number
}

/**
 * How many new words may be added now. A deck with no progress yet gets its first batch,
 * which fills the whole pool and is not limited by the daily cap.
 */
export function planNewWords(counts: NewWordCounts): number {
  if (counts.startedCount === 0) return counts.poolSize
  if (counts.dueCount > NEW_WORD_DUE_BACKLOG_LIMIT) return 0
  const freeSlots = counts.poolSize - counts.slotCount
  const leftToday = counts.perDay - counts.newToday
  return Math.max(0, Math.min(freeSlots, leftToday))
}

export type NewWordBlock =
  | { kind: 'backlog'; dueCount: number }
  | { kind: 'pool'; poolSize: number; freeSlots: number }

/**
 * What keeps planNewWords below the day's allowance, if anything does, so the app can say so.
 * Null when the allowance is simply used up, no word is left to start, or it is the first batch.
 */
export function newWordBlock(counts: NewWordCounts, notStarted: number): NewWordBlock | null {
  if (counts.startedCount === 0 || notStarted <= 0) return null
  if (counts.dueCount > NEW_WORD_DUE_BACKLOG_LIMIT) {
    return { kind: 'backlog', dueCount: counts.dueCount }
  }
  const freeSlots = Math.max(0, counts.poolSize - counts.slotCount)
  const wanted = Math.min(counts.perDay - counts.newToday, notStarted)
  return freeSlots < wanted ? { kind: 'pool', poolSize: counts.poolSize, freeSlots } : null
}

export type NewWordProgressRow = {
  vocab_item_id: string
  interval_days: number
  due_date: string
  review_count: number
  last_reviewed_at: string | null
}

export type NewWordDays = {
  /** Europe/Helsinki calendar date, the one the daily cap is counted in. */
  helsinkiToday: string
  /** Device calendar date at the instant that Helsinki day began. */
  dayStartLocalDate: string
}

/** Device calendar date (YYYY-MM-DD) of an instant, the form due_date is written in. */
function localIsoDate(instant: Date): string {
  const month = String(instant.getMonth() + 1).padStart(2, '0')
  const day = String(instant.getDate()).padStart(2, '0')
  return `${instant.getFullYear()}-${month}-${day}`
}

export function newWordDays(now: Date): NewWordDays {
  return {
    helsinkiToday: helsinkiIsoDate(now),
    dayStartLocalDate: localIsoDate(helsinkiDayStart(now)),
  }
}

/**
 * What the progress row alone says, since it has no creation time:
 * - never reviewed, and enrolled during this Helsinki day: enrolling sets due_date to the device
 *   date, which cannot be earlier than the device date at the start of that day, or
 * - reviewed exactly once, and that review was today in Helsinki.
 * A device outside Finland can review a word twice in one Helsinki day, after which the row no
 * longer shows it; the study log does (see newWordsToAdd). Where the dates are ambiguous a word
 * is counted, so fewer words are added rather than more.
 */
export function isNewToday(row: NewWordProgressRow, days: NewWordDays): boolean {
  if (row.review_count === 0) return row.due_date >= days.dayStartLocalDate
  if (row.review_count !== 1 || !row.last_reviewed_at) return false
  return helsinkiIsoDate(new Date(row.last_reviewed_at)) === days.helsinkiToday
}

export type NewWordOptions = {
  poolSize: number
  /** The daily cap in force today. */
  perDay: number
  /** Device calendar date, for what is due. */
  localToday: string
  now: Date
  /** Words with a 'new' study log entry for this Helsinki day. */
  loggedNewIds?: string[]
}

/** The counts of one user's progress rows in one deck. */
export function countNewWords(
  rows: NewWordProgressRow[],
  options: NewWordOptions,
): NewWordCounts {
  const days = newWordDays(options.now)
  const newToday = new Set(options.loggedNewIds)
  for (const row of rows) {
    if (isNewToday(row, days)) newToday.add(row.vocab_item_id)
  }
  return {
    poolSize: options.poolSize,
    perDay: options.perDay,
    startedCount: rows.length,
    slotCount: rows.filter((row) => row.interval_days < NEW_WORD_SLOT_INTERVAL_DAYS).length,
    dueCount: rows.filter((row) => row.due_date <= options.localToday).length,
    newToday: newToday.size,
  }
}

/** planNewWords for the progress rows of one user in one deck. */
export function newWordsToAdd(rows: NewWordProgressRow[], options: NewWordOptions): number {
  return planNewWords(countNewWords(rows, options))
}
