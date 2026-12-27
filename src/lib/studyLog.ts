import type { SupabaseClient } from '@supabase/supabase-js'
import type {
  StudyLogDay,
  StudyLogEntry,
  StudyLogLabel,
  StudyLogUser,
} from '../types/database'
import type { ValidLine } from './deckParser'
import { helsinkiIsoDate, isIsoDate } from './helsinkiDate'

/**
 * Study log ("Nhật ký học") data layer.
 *
 * Write side: logCard() is called where the app saves SRS results for a card of a saved deck
 * (ReviewPage). It is NOT called by the free file practice (FilePracticePage) or by
 * Level 2 practice, so those never reach the log.
 * Read side: day list, entries for a day, user list, and "words I learned" for a Helsinki day.
 *
 * The functions take a Supabase client so tests can pass a fake; the app-wide instance is
 * built in studyLogService.ts.
 */

export type StudyLogClient = Pick<SupabaseClient, 'from' | 'rpc' | 'auth'>

/** Who to show: one user's id, or null for everybody. */
export type StudyLogUserFilter = string | null

export type LogCardResult = { logged: true } | { logged: false; reason: string }

/** Thrown by the read functions when the database call fails. */
export class StudyLogError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.name = 'StudyLogError'
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const ENTRY_COLUMNS =
  'id, user_id, vocab_item_id, deck_id, finnish_word, translation, deck_name, label, log_date, created_at'

/** PostgREST caps one response (Supabase default 1000 rows), so entries are read page by page. */
const ENTRY_PAGE_SIZE = 1000

/** Postgres unique_violation: the card is already in today's log, which is fine. */
const UNIQUE_VIOLATION = '23505'

/**
 * 'new' when the card is learned for the first time (review_count is still 0 before the
 * SRS update), otherwise 'review'.
 */
export function labelForReviewCount(reviewCount: number): StudyLogLabel {
  return reviewCount <= 0 ? 'new' : 'review'
}

/** Words from the free file practice get ids like "file-3"; only real vocab_items rows are logged. */
export function isLoggableVocabItemId(id: string): boolean {
  return UUID_RE.test(id)
}

function assertDate(date: string): void {
  if (!isIsoDate(date)) {
    throw new StudyLogError(`Invalid date "${date}", expected YYYY-MM-DD`)
  }
}

/** Distinct words (by word + meaning) in log order, as lines the free file practice accepts. */
export function entriesToPracticeLines(entries: StudyLogEntry[]): ValidLine[] {
  const seen = new Set<string>()
  const lines: ValidLine[] = []
  for (const entry of entries) {
    const key = `${entry.finnish_word.trim().toLowerCase()}\u0000${entry.translation.trim().toLowerCase()}`
    if (seen.has(key)) continue
    seen.add(key)
    lines.push({
      lineNumber: lines.length + 1,
      finnishWord: entry.finnish_word,
      translation: entry.translation,
    })
  }
  return lines
}

export function createStudyLog(client: StudyLogClient, options: { now?: () => Date } = {}) {
  const now = options.now ?? (() => new Date())

  /** Helsinki calendar day (YYYY-MM-DD) for "today". */
  function today(): string {
    return helsinkiIsoDate(now())
  }

  /**
   * Record that the current user learned/reviewed a card. Never throws and never blocks
   * studying: a failed log write is reported in the result and ignored by the caller.
   * The database fills user, day (Europe/Helsinki), time and the word/deck snapshot; the
   * first entry of a card per day wins, repeats the same day are ignored.
   */
  async function logCard(vocabItemId: string, label: StudyLogLabel): Promise<LogCardResult> {
    if (!isLoggableVocabItemId(vocabItemId)) {
      return { logged: false, reason: 'not a saved deck card' }
    }
    try {
      const { error } = await client
        .from('study_log')
        .upsert(
          { vocab_item_id: vocabItemId, label },
          { onConflict: 'user_id,vocab_item_id,log_date', ignoreDuplicates: true },
        )
      if (error && error.code !== UNIQUE_VIOLATION) {
        console.error('study log: write failed', error)
        return { logged: false, reason: error.message }
      }
      return { logged: true }
    } catch (err) {
      console.error('study log: write failed', err)
      return { logged: false, reason: err instanceof Error ? err.message : 'unknown error' }
    }
  }

  /** Days that have entries (newest first). userId null = everybody. */
  async function listDays(userId: StudyLogUserFilter): Promise<StudyLogDay[]> {
    const { data, error } = await client.rpc('study_log_days', { p_user_id: userId })
    if (error) throw new StudyLogError('Could not load log days', { cause: error })
    return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
      date: String(row.log_date),
      word_count: Number(row.word_count),
      new_count: Number(row.new_count),
      review_count: Number(row.review_count),
    }))
  }

  /**
   * Entries of one Helsinki day (YYYY-MM-DD), oldest first. userId null = everybody.
   * Reads every page, so a busy day is never cut at the server row limit.
   */
  async function listEntries(date: string, userId: StudyLogUserFilter): Promise<StudyLogEntry[]> {
    assertDate(date)
    const entries: StudyLogEntry[] = []
    for (let from = 0; ; from += ENTRY_PAGE_SIZE) {
      let query = client.from('study_log').select(ENTRY_COLUMNS).eq('log_date', date)
      if (userId) query = query.eq('user_id', userId)
      const { data, error } = await query
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })
        .range(from, from + ENTRY_PAGE_SIZE - 1)
      if (error) throw new StudyLogError('Could not load log entries', { cause: error })
      const page = (data ?? []) as unknown as StudyLogEntry[]
      entries.push(...page)
      if (page.length < ENTRY_PAGE_SIZE) return entries
    }
  }

  /** Users who have at least one log entry, for the user filter. */
  async function listUsers(): Promise<StudyLogUser[]> {
    const { data, error } = await client.rpc('study_log_users')
    if (error) throw new StudyLogError('Could not load log users', { cause: error })
    // Pick fields explicitly so nothing else the backend returns reaches the UI.
    return ((data ?? []) as StudyLogUser[]).map((row) => ({
      user_id: row.user_id,
      display_name: row.display_name,
    }))
  }

  /**
   * Words the signed-in user learned/reviewed on one Helsinki day. Always the caller's own
   * log; there is no user parameter on purpose, so the page filter cannot leak other people.
   */
  async function listOwnEntries(date: string): Promise<StudyLogEntry[]> {
    assertDate(date)
    const { data, error } = await client.auth.getUser()
    if (error || !data.user) {
      throw new StudyLogError('Not signed in', { cause: error })
    }
    return listEntries(date, data.user.id)
  }

  /**
   * Words the signed-in user learned/reviewed today (Helsinki day). Always the caller's own
   * log and always today.
   */
  async function listOwnTodayEntries(): Promise<StudyLogEntry[]> {
    return listOwnEntries(today())
  }

  /** Own words of one Helsinki day as lines for the free file practice (no file needed). */
  async function listOwnPracticeLines(date: string): Promise<ValidLine[]> {
    return entriesToPracticeLines(await listOwnEntries(date))
  }

  /** Today's own words as lines for the free file practice (no file needed). */
  async function listOwnTodayPracticeLines(): Promise<ValidLine[]> {
    return listOwnPracticeLines(today())
  }

  return {
    today,
    logCard,
    listDays,
    listEntries,
    listUsers,
    listOwnEntries,
    listOwnTodayEntries,
    listOwnPracticeLines,
    listOwnTodayPracticeLines,
  }
}

export type StudyLog = ReturnType<typeof createStudyLog>
