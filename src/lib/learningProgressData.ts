import type { StudyLogDay } from '../types/database'
import { DEFAULT_DAILY_NEW_WORDS, loadDailyNewWords } from './dailyNewWords'
import { addIsoDays } from './helsinkiDate'
import {
  FORECAST_LOG_DAYS,
  studiedDecks,
  summarizeTotals,
  weeklyCounts,
  type DeckInput,
  type DeckLogEntry,
  type DeckProgress,
  type ProgressInput,
  type Totals,
  type WeekCount,
} from './learningProgress'
import { createStudyLog, type StudyLogClient } from './studyLog'

/**
 * Reads what the home page "Tiến độ học" block needs, for one user only. The study log is
 * readable by everyone signed in, so every query here filters by user id explicitly.
 */

/** PostgREST returns at most this many rows per request. */
const PAGE_SIZE = 1000

export type LearningProgress = {
  totals: Totals
  weeks: WeekCount[]
  decks: DeckProgress[]
}

type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>

async function readAll<T>(page: (from: number, to: number) => Page<T>): Promise<T[]> {
  const all: T[] = []
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await page(from, from + PAGE_SIZE - 1)
    if (error) throw new Error(error.message)
    const rows = data ?? []
    all.push(...rows)
    if (rows.length < PAGE_SIZE) return all
  }
}

type DeckRow = {
  id: string
  name: string
  active_pool_size: number
  vocab_items: { count: number }[] | null
}

type ProgressRow = Omit<ProgressInput, 'deckId'> & {
  vocab_items: { deck_id: string } | { deck_id: string }[] | null
}

export async function loadLearningProgress(
  client: StudyLogClient,
  userId: string,
  today: string,
): Promise<LearningProgress> {
  // An empty id would make the study log functions answer for everybody.
  if (!userId) throw new Error('loadLearningProgress needs a user id')

  const since = addIsoDays(today, -FORECAST_LOG_DAYS)
  const [deckRows, progressRows, days, entries, dailyNewWords] = await Promise.all([
    readAll<DeckRow>((from, to) =>
      client
        .from('decks')
        .select('id, name, active_pool_size, vocab_items(count)')
        .eq('owner_id', userId)
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to),
    ),
    readAll<ProgressRow>(
      (from, to) =>
        client
          .from('user_vocab_progress')
          .select(
            'ease_factor, interval_days, due_date, review_count, last_reviewed_at, vocab_items!inner(deck_id)',
          )
          .eq('user_id', userId)
          .order('id', { ascending: true })
          .range(from, to) as unknown as Page<ProgressRow>,
    ),
    createStudyLog(client).listDays(userId) as Promise<StudyLogDay[]>,
    readAll<DeckLogEntry>((from, to) =>
      client
        .from('study_log')
        .select('deck_id, log_date, label')
        .eq('user_id', userId)
        .gte('log_date', since)
        .order('log_date', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to),
    ),
    loadDailyNewWords(client),
  ])
  if (dailyNewWords.error) throw new Error(dailyNewWords.error.message)

  const decks: DeckInput[] = deckRows.map((deck) => ({
    id: deck.id,
    name: deck.name,
    poolSize: deck.active_pool_size,
    newPerDay: (dailyNewWords.limits.get(deck.id) ?? DEFAULT_DAILY_NEW_WORDS).next,
    totalWords: deck.vocab_items?.[0]?.count ?? 0,
  }))
  const progress: ProgressInput[] = []
  for (const { vocab_items, ...row } of progressRows) {
    const vocab = Array.isArray(vocab_items) ? vocab_items[0] : vocab_items
    if (vocab) progress.push({ ...row, deckId: vocab.deck_id })
  }

  return {
    totals: summarizeTotals(days, today),
    weeks: weeklyCounts(days, today),
    decks: studiedDecks(decks, progress, entries, today),
  }
}
