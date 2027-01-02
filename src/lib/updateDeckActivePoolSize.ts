import type { SupabaseClient } from '@supabase/supabase-js'
import { activePoolSizeRangeMessage, isValidActivePoolSize } from './deckLimits'
import { m } from '../i18n'

export type DeckUpdateClient = Pick<SupabaseClient, 'from'>

/**
 * Owner-only update of decks.active_pool_size.
 * Filters by owner_id on the client; RLS still rejects updates from anyone else.
 */
/** `error` is read when shown, so it follows a language switch. */
function failure(message: () => string): { error: string } {
  return {
    get error() {
      return message()
    },
  }
}

export async function updateDeckActivePoolSize(
  client: DeckUpdateClient,
  args: { deckId: string; ownerId: string; activePoolSize: number },
): Promise<{ error: string | null }> {
  if (!isValidActivePoolSize(args.activePoolSize)) {
    return failure(activePoolSizeRangeMessage)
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
    return failure(() => m().deck.saveFailed)
  }

  if (!data) {
    return failure(() => m().deck.saveFailed)
  }

  return { error: null }
}
