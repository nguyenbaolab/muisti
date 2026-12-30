import type { SupabaseClient } from '@supabase/supabase-js'

export type VocabCardDeleteClient = Pick<SupabaseClient, 'from'>

/** The ids travel in the request URL, so a large selection is sent in several requests. */
export const VOCAB_DELETE_BATCH_SIZE = 100

/** How many words the confirmation names one by one before it only gives the count. */
const NAMED_WORDS_LIMIT = 5

export const VOCAB_DELETE_SHARED_WARNING =
  'Deck này đang công khai: từ sẽ mất với cả người khác đang xem hoặc học deck này, cùng tiến độ học của họ. Bản họ đã clone không bị ảnh hưởng.'

/** `words` are the Finnish words about to be deleted; `shared` = other people can reach the deck. */
export function vocabDeleteConfirmMessage(words: string[], shared: boolean): string {
  const single = words.length === 1
  const named = words.map((word) => `«${word}»`).join(', ')
  const question = single
    ? `Xóa từ ${named}?`
    : words.length <= NAMED_WORDS_LIMIT
      ? `Xóa ${words.length} từ: ${named}?`
      : `Xóa ${words.length} từ đã chọn?`
  const loss = `Tiến độ học của ${single ? 'từ này' : 'các từ này'} cũng bị xóa. Không thể hoàn tác.`
  return [question, loss, ...(shared ? [VOCAB_DELETE_SHARED_WARNING] : []), 'Nhật ký học đã ghi vẫn giữ nguyên.'].join(
    '\n\n',
  )
}

function deleteError(deleted: number, left: number): string {
  if (deleted === 0) {
    return `Không xóa được ${left === 1 ? 'từ' : `${left} từ`}. Tải lại trang rồi thử lại.`
  }
  return `Đã xóa ${deleted} từ, còn ${left} từ chưa xóa được. Tải lại trang rồi thử lại.`
}

/**
 * Delete cards of one deck. The database removes their progress and cached exercises with them,
 * and keeps study log entries (their card id becomes null).
 * RLS lets only the deck owner delete, and refuses others without an error: the request succeeds
 * with 0 rows. So only the ids the database returns count as deleted.
 */
export async function deleteVocabCards(
  client: VocabCardDeleteClient,
  args: { deckId: string; vocabItemIds: string[] },
): Promise<{ deletedIds: string[]; error: string | null }> {
  const deletedIds: string[] = []

  for (let from = 0; from < args.vocabItemIds.length; from += VOCAB_DELETE_BATCH_SIZE) {
    const { data, error } = await client
      .from('vocab_items')
      .delete()
      .eq('deck_id', args.deckId)
      .in('id', args.vocabItemIds.slice(from, from + VOCAB_DELETE_BATCH_SIZE))
      .select('id')

    if (error) {
      console.error(error)
      break
    }
    deletedIds.push(...((data ?? []) as { id: string }[]).map((row) => row.id))
  }

  const left = args.vocabItemIds.length - deletedIds.length
  return { deletedIds, error: left > 0 ? deleteError(deletedIds.length, left) : null }
}
