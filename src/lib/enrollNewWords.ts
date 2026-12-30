import type { SupabaseClient } from '@supabase/supabase-js'
import { helsinkiIsoDate } from './helsinkiDate'
import { newWordsToAdd, type NewWordProgressRow } from './newWords'

export const ENROLL_ERROR_COPY = 'Không thêm được từ mới. Thử lại sau.'

/** Schema defaults on user_vocab_progress: ease_factor 2.5, interval_days 0, review_count 0. */
const ENROLL_EASE_FACTOR = 2.5
const ENROLL_INTERVAL_DAYS = 0
const ENROLL_REVIEW_COUNT = 0

/** Postgres unique_violation: another tab enrolled the same word first. */
const UNIQUE_VIOLATION = '23505'

export type EnrollResult = { fatalError: string | null; enrolledCount: number }

/** FNV-1a with a final mix: a number that spreads words evenly and is the same every time. */
function orderKey(userId: string, wordId: string): number {
  let hash = 0x811c9dc5
  for (const char of `${userId}:${wordId}`) {
    hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193)
  }
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b)
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35)
  return (hash ^ (hash >>> 16)) >>> 0
}

/**
 * The order a user's new words are taken in: looks random, differs between users, never changes.
 * Two sessions starting at once therefore pick the same words, the second insert hits the
 * unique constraint as a whole, and the daily cap holds.
 */
export function newWordOrder(userId: string, wordIds: string[]): string[] {
  return wordIds
    .map((id) => ({ id, key: orderKey(userId, id) }))
    .sort((a, b) => a.key - b.key || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map(({ id }) => id)
}

/**
 * Add new words of a deck to the user's progress, as many as the rule in newWords.ts allows.
 * A deck is limited to 500 words on upload, so one request returns all of its progress rows.
 */
export async function enrollNewWords(
  client: Pick<SupabaseClient, 'from'>,
  args: {
    userId: string
    deckId: string
    /** Device calendar date (todayLocalIsoDate), used for due_date. */
    todayIso: string
    now?: Date
  },
): Promise<EnrollResult> {
  const fail = (step: string, error: unknown): EnrollResult => {
    console.error(`enrollNewWords: ${step}`, error)
    return { fatalError: ENROLL_ERROR_COPY, enrolledCount: 0 }
  }
  const none: EnrollResult = { fatalError: null, enrolledCount: 0 }

  const { data: deckData, error: deckError } = await client
    .from('decks')
    .select('active_pool_size')
    .eq('id', args.deckId)
    .single()
  if (deckError) return fail('deck', deckError)

  const { data: progressData, error: progressError } = await client
    .from('user_vocab_progress')
    .select(
      'vocab_item_id, interval_days, due_date, review_count, last_reviewed_at, vocab_items!inner(deck_id)',
    )
    .eq('user_id', args.userId)
    .eq('vocab_items.deck_id', args.deckId)
  if (progressError) return fail('progress', progressError)

  const progress = (progressData ?? []) as unknown as NewWordProgressRow[]
  const now = args.now ?? new Date()

  // Words first studied this Helsinki day, which the progress rows can lose track of on a
  // device outside Finland. A deck with no progress gets its first batch whatever the log says.
  let loggedNewIds: string[] = []
  if (progress.length > 0) {
    const { data: logData, error: logError } = await client
      .from('study_log')
      .select('vocab_item_id')
      .eq('user_id', args.userId)
      .eq('deck_id', args.deckId)
      .eq('log_date', helsinkiIsoDate(now))
      .eq('label', 'new')
    // Not fatal: studying does not depend on the log, and the progress rows still count.
    if (logError) console.error('enrollNewWords: study log', logError)
    loggedNewIds = ((logData ?? []) as { vocab_item_id: string | null }[]).flatMap((row) =>
      row.vocab_item_id ? [row.vocab_item_id] : [],
    )
  }

  const needed = newWordsToAdd(progress, {
    poolSize: deckData?.active_pool_size as number,
    localToday: args.todayIso,
    now,
    loggedNewIds,
  })
  if (needed <= 0) return none

  const { data: vocabData, error: vocabError } = await client
    .from('vocab_items')
    .select('id')
    .eq('deck_id', args.deckId)
  if (vocabError) return fail('vocabIds', vocabError)

  const enrolled = new Set(progress.map((row) => row.vocab_item_id))
  const candidates = ((vocabData ?? []) as { id: string }[])
    .map((row) => row.id)
    .filter((id) => !enrolled.has(id))
  const selected = newWordOrder(args.userId, candidates).slice(0, needed)
  if (selected.length === 0) return none

  const rows = selected.map((vocabItemId) => ({
    user_id: args.userId,
    vocab_item_id: vocabItemId,
    ease_factor: ENROLL_EASE_FACTOR,
    interval_days: ENROLL_INTERVAL_DAYS,
    due_date: args.todayIso,
    review_count: ENROLL_REVIEW_COUNT,
  }))

  const { error: insertError } = await client.from('user_vocab_progress').insert(rows)
  if (insertError) {
    // Another session added these words first, so the due queue has them.
    if (insertError.code === UNIQUE_VIOLATION) return none
    return fail('insert', insertError)
  }

  return { fatalError: null, enrolledCount: rows.length }
}
