import type { SupabaseClient } from '@supabase/supabase-js'
import {
  NEW_WORD_DUE_BACKLOG_LIMIT,
  NEW_WORDS_PER_DAY_DEFAULT,
  NEW_WORDS_PER_DAY_MAX,
  NEW_WORDS_PER_DAY_MIN,
  type NewWordBlock,
} from './newWords'

/*
 * Each user's own number of new words per day, per deck. A saved number applies from the next
 * Europe/Helsinki day. The database decides both when a number was saved and which one is in
 * force today (migration 20261230_013), so nothing here reads the device clock.
 */

export type DailyNewWords = {
  /** In force now. */
  today: number
  /** In force from tomorrow: the number last saved. */
  next: number
}

export const DEFAULT_DAILY_NEW_WORDS: DailyNewWords = {
  today: NEW_WORDS_PER_DAY_DEFAULT,
  next: NEW_WORDS_PER_DAY_DEFAULT,
}

/** Every number a learner can choose. */
export const NEW_WORDS_PER_DAY_CHOICES = Array.from(
  { length: NEW_WORDS_PER_DAY_MAX - NEW_WORDS_PER_DAY_MIN + 1 },
  (_, i) => NEW_WORDS_PER_DAY_MIN + i,
)

export const DAILY_NEW_WORDS_UNREAD_NOTICE =
  'Chưa thêm từ mới vì không đọc được số từ mới mỗi ngày.'

export const DAILY_NEW_WORDS_SAVE_ERROR = 'Không lưu được số từ mới mỗi ngày. Thử lại sau.'

export function isValidNewWordsPerDay(value: number): boolean {
  return (
    Number.isInteger(value) && value >= NEW_WORDS_PER_DAY_MIN && value <= NEW_WORDS_PER_DAY_MAX
  )
}

/** PostgREST / Postgres "no such function": the app is deployed and the migration is not yet run. */
const MISSING_FUNCTION = ['PGRST202', '42883']

type LimitRow = { deck_id: string; today_words: number; next_words: number }

/**
 * The signed-in user's numbers by deck id. A deck not in the map has the default.
 * While the migration has not been run nobody can have saved anything, so the map is empty
 * rather than an error.
 */
export async function loadDailyNewWords(
  client: Pick<SupabaseClient, 'rpc'>,
): Promise<{ limits: Map<string, DailyNewWords>; error: { message: string } | null }> {
  const { data, error } = await client.rpc('my_new_word_limits')
  const limits = new Map<string, DailyNewWords>()
  if (error) {
    return { limits, error: MISSING_FUNCTION.includes(error.code) ? null : error }
  }
  for (const row of (data ?? []) as LimitRow[]) {
    limits.set(row.deck_id, { today: row.today_words, next: row.next_words })
  }
  return { limits, error: null }
}

export async function saveDailyNewWords(
  client: Pick<SupabaseClient, 'from'>,
  args: { userId: string; deckId: string; words: number },
): Promise<{ error: string } | { error: null; saved: DailyNewWords }> {
  if (!isValidNewWordsPerDay(args.words)) {
    return { error: `Chọn số nguyên từ ${NEW_WORDS_PER_DAY_MIN} đến ${NEW_WORDS_PER_DAY_MAX}.` }
  }
  // Only the chosen number is sent; the trigger fills in the rest.
  const { data, error } = await client
    .from('deck_new_word_settings')
    .upsert(
      { user_id: args.userId, deck_id: args.deckId, words_per_day: args.words },
      { onConflict: 'user_id,deck_id' },
    )
    .select('words_per_day, previous_words_per_day')
    .single()
  if (error || !data) {
    console.error('saveDailyNewWords', error)
    return { error: DAILY_NEW_WORDS_SAVE_ERROR }
  }
  // Saved just now, so the number it replaces is still today's.
  const row = data as { words_per_day: number; previous_words_per_day: number }
  return { error: null, saved: { today: row.previous_words_per_day, next: row.words_per_day } }
}

export function newWordsOverPoolMessage(words: number, poolSize: number): string {
  return `Có thể thêm ít hơn ${words} từ vì số từ học cùng lúc là ${poolSize}.`
}

export function dailyNewWordsMessage({ today, next }: DailyNewWords): string {
  return `Hôm nay: ${today} từ. Từ ngày mai: ${next} từ.`
}

/**
 * Why fewer new words are added than the daily number allows. `when` is 'session' for a review
 * that has already run: by then the due words may have been cleared.
 */
export function newWordBlockMessage(block: NewWordBlock, when: 'now' | 'session'): string {
  const limit = NEW_WORD_DUE_BACKLOG_LIMIT
  if (block.kind === 'backlog') {
    return when === 'now'
      ? `Chưa thêm từ mới vì đang có ${block.dueCount} từ đến hạn (hơn ${limit}). Ôn bớt thì từ mới sẽ được thêm lại.`
      : `Phiên này không thêm từ mới vì lúc bắt đầu có ${block.dueCount} từ đến hạn (hơn ${limit}).`
  }
  const prefix = when === 'now' ? '' : 'Phiên này: '
  const full = `số từ học cùng lúc (${block.poolSize})`
  const text =
    block.freeSlots === 0
      ? `chưa thêm được từ mới vì ${full} đã đầy. Từ có lịch ôn xa hơn sẽ nhường chỗ.`
      : `chỉ thêm được ${block.freeSlots} từ mới vì ${full} chỉ còn chừng đó chỗ.`
  return prefix ? prefix + text : text[0].toUpperCase() + text.slice(1)
}
