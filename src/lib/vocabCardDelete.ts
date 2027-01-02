import type { SupabaseClient } from '@supabase/supabase-js'
import { m } from '../i18n'

export type VocabCardDeleteClient = Pick<SupabaseClient, 'from'>

/** The ids travel in the request URL, so a large selection is sent in several requests. */
export const VOCAB_DELETE_BATCH_SIZE = 100

/** How many words the confirmation names one by one before it only gives the count. */
const NAMED_WORDS_LIMIT = 5

/** `words` are the Finnish words about to be deleted; `shared` = other people can reach the deck. */
export function vocabDeleteConfirmMessage(words: string[], shared: boolean): string {
  const t = m().vocabDelete
  const single = words.length === 1
  const named = words.map((word) => `«${word}»`).join(', ')
  const question = single
    ? t.askOne(named)
    : words.length <= NAMED_WORDS_LIMIT
      ? t.askNamed(words.length, named)
      : t.askCount(words.length)
  return [question, t.loss(single), ...(shared ? [t.shared] : []), t.logKept].join('\n\n')
}

function deleteError(deleted: number, left: number, unknown: boolean): string {
  const t = m().vocabDelete
  if (unknown) return t.unknown(deleted, left)
  return deleted === 0 ? t.noneDeleted(left) : t.partial(deleted, left)
}

/** Which of `ids` the deck still has, or null when that cannot be read. */
async function wordsLeft(
  client: VocabCardDeleteClient,
  deckId: string,
  ids: string[],
): Promise<Set<string> | null> {
  // The words are read inside their deck, so that none of them coming back means they are gone:
  // a caller who can no longer see the deck (a lost session) gets no deck at all, hence an error.
  const { data, error } = await client
    .from('decks')
    .select('id, vocab_items(id)')
    .eq('id', deckId)
    .in('vocab_items.id', ids)
    .single()

  if (error || !data) {
    console.error(error)
    return null
  }
  return new Set((data as { vocab_items: { id: string }[] }).vocab_items.map((row) => row.id))
}

/**
 * Delete cards of one deck. The database removes their progress and cached exercises with them,
 * and keeps study log entries (their card id becomes null).
 * RLS lets only the deck owner delete, and refuses others without an error: the request succeeds
 * with 0 rows. So an id counts as deleted when the database returns it, or when it is no longer
 * there: the answer to a delete can be lost after the database has done it.
 */
export async function deleteVocabCards(
  client: VocabCardDeleteClient,
  args: { deckId: string; vocabItemIds: string[] },
): Promise<{ deletedIds: string[]; error: string | null }> {
  const deletedIds: string[] = []
  let unknown = false

  for (let from = 0; from < args.vocabItemIds.length; from += VOCAB_DELETE_BATCH_SIZE) {
    const batch = args.vocabItemIds.slice(from, from + VOCAB_DELETE_BATCH_SIZE)
    const { data, error } = await client
      .from('vocab_items')
      .delete()
      .eq('deck_id', args.deckId)
      .in('id', batch)
      .select('id')

    if (error) console.error(error)
    const returned = new Set(((data ?? []) as { id: string }[]).map((row) => row.id))
    if (returned.size === batch.length) {
      deletedIds.push(...batch)
      continue
    }

    const still = await wordsLeft(client, args.deckId, batch)
    const gone = batch.filter((id) => returned.has(id) || (still !== null && !still.has(id)))
    deletedIds.push(...gone)
    unknown = still === null
    if (unknown || (error && gone.length < batch.length)) break
  }

  const left = args.vocabItemIds.length - deletedIds.length
  const wasUnknown = unknown
  return {
    deletedIds,
    get error() {
      return left > 0 ? deleteError(deletedIds.length, left, wasUnknown) : null
    },
  }
}
