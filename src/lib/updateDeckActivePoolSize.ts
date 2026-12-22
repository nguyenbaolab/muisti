import type { SupabaseClient } from '@supabase/supabase-js'
import { activePoolSizeRangeMessage, isValidActivePoolSize } from './deckLimits'

export type DeckUpdateClient = Pick<SupabaseClient, 'from'>

const SAVE_FAILED = 'Không lưu được thay đổi. Thử lại sau.'

/**
 * Owner-only update of decks.active_pool_size.
 * Filters by owner_id on the client; RLS still rejects updates from anyone else.
 */
export async function updateDeckActivePoolSize(
  client: DeckUpdateClient,
  args: { deckId: string; ownerId: string; activePoolSize: number },
): Promise<{ error: string | null }> {
  if (!isValidActivePoolSize(args.activePoolSize)) {
    return { error: activePoolSizeRangeMessage() }
  }

  const { data, error } = await client
    .from('decks')
    .update({ active_pool_size: args.activePoolSize })
    .eq('id', args.deckId)
    .eq('owner_id', args.ownerId)
    .select('id')
    .maybeSingle()

  if (error) {
    console.error(error)
    return { error: SAVE_FAILED }
  }

  if (!data) {
    return { error: SAVE_FAILED }
  }

  return { error: null }
}
