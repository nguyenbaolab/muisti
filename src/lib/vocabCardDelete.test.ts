import assert from 'node:assert/strict'
import { beforeEach, describe, it, mock } from 'node:test'
import {
  VOCAB_DELETE_BATCH_SIZE,
  VOCAB_DELETE_SHARED_WARNING,
  deleteVocabCards,
  vocabDeleteConfirmMessage,
  type VocabCardDeleteClient,
} from './vocabCardDelete.ts'

type Request = { table: string; deckId: unknown; ids: string[] }

let requests: Request[] = []
/** Reads made to find out what is still in the deck. */
let checks: { deckId: unknown; ids: string[] }[] = []

/** The read after a delete that did not account for every id: the deck with the words left in it. */
function deckRead(left: (ids: string[]) => string[] | 'error') {
  const check = { deckId: undefined as unknown, ids: [] as string[] }
  const builder = {
    select: () => builder,
    eq: (_key: string, value: unknown) => {
      check.deckId = value
      return builder
    },
    in: (_key: string, ids: string[]) => {
      check.ids = ids
      return builder
    },
    single: async () => {
      checks.push(check)
      const result = left(check.ids)
      return result === 'error'
        ? { data: null, error: { message: 'offline' } }
        : { data: { id: check.deckId, vocab_items: result.map((id) => ({ id })) }, error: null }
    },
  }
  return builder
}

/**
 * `answer` says which of the requested ids the delete returns, or that the request fails.
 * `left` says which of them the database still has when asked afterwards.
 */
function client(
  answer: (ids: string[], call: number) => string[] | 'error',
  left: (ids: string[]) => string[] | 'error' = (ids) => ids,
): VocabCardDeleteClient {
  return {
    from(table: string) {
      if (table === 'decks') return deckRead(left)
      const request: Request = { table, deckId: undefined, ids: [] }
      const builder = {
        delete: () => builder,
        eq: (key: string, value: unknown) => {
          if (key === 'deck_id') request.deckId = value
          return builder
        },
        in: (_key: string, ids: string[]) => {
          request.ids = ids
          return builder
        },
        select: async () => {
          requests.push(request)
          const result = answer(request.ids, requests.length)
          return result === 'error'
            ? { data: null, error: { message: 'boom' } }
            : { data: result.map((id) => ({ id })), error: null }
        },
      }
      return builder
    },
  } as unknown as VocabCardDeleteClient
}

const ids = (count: number) => Array.from({ length: count }, (_, index) => `w${index}`)

describe('deleteVocabCards', () => {
  beforeEach(() => {
    requests = []
    checks = []
    mock.method(console, 'error', () => {})
  })

  it('deletes only inside the given deck and reports what the database deleted', async () => {
    const result = await deleteVocabCards(client((requested) => requested), {
      deckId: 'd1',
      vocabItemIds: ['a', 'b'],
    })

    assert.deepEqual(result, { deletedIds: ['a', 'b'], error: null })
    assert.deepEqual(requests, [{ table: 'vocab_items', deckId: 'd1', ids: ['a', 'b'] }])
  })

  it('treats a delete of 0 rows without an error as a failure', async () => {
    const result = await deleteVocabCards(client(() => []), { deckId: 'd1', vocabItemIds: ['a'] })

    assert.deepEqual(result.deletedIds, [])
    assert.equal(result.error, 'Không xóa được từ. Tải lại trang rồi thử lại.')
  })

  it('reports a partly refused delete with both counts', async () => {
    const result = await deleteVocabCards(client(() => ['a']), { deckId: 'd1', vocabItemIds: ['a', 'b', 'c'] })

    assert.deepEqual(result.deletedIds, ['a'])
    assert.equal(result.error, 'Đã xóa 1 từ, còn 2 từ chưa xóa được. Tải lại trang rồi thử lại.')
  })

  it('sends a large selection in batches', async () => {
    const all = ids(VOCAB_DELETE_BATCH_SIZE * 2 + 5)

    const result = await deleteVocabCards(client((requested) => requested), { deckId: 'd1', vocabItemIds: all })

    assert.deepEqual(
      requests.map((request) => request.ids.length),
      [VOCAB_DELETE_BATCH_SIZE, VOCAB_DELETE_BATCH_SIZE, 5],
    )
    assert.deepEqual(result, { deletedIds: all, error: null })
  })

  it('stops at the first failed request and keeps what earlier ones deleted', async () => {
    const all = ids(VOCAB_DELETE_BATCH_SIZE * 2 + 5)

    const result = await deleteVocabCards(
      client((requested, call) => (call === 2 ? 'error' : requested)),
      { deckId: 'd1', vocabItemIds: all },
    )

    assert.equal(requests.length, 2)
    assert.equal(result.deletedIds.length, VOCAB_DELETE_BATCH_SIZE)
    assert.match(result.error ?? '', new RegExp(`còn ${VOCAB_DELETE_BATCH_SIZE + 5} từ chưa xóa được`))
  })

  it('counts words as deleted when only the answer to the delete was lost', async () => {
    const result = await deleteVocabCards(
      client(() => 'error', () => []),
      { deckId: 'd1', vocabItemIds: ['a', 'b'] },
    )

    assert.deepEqual(result, { deletedIds: ['a', 'b'], error: null })
    assert.deepEqual(checks, [{ deckId: 'd1', ids: ['a', 'b'] }])
  })

  it('goes on to the next batches after a lost answer that turns out to be a delete', async () => {
    const all = ids(VOCAB_DELETE_BATCH_SIZE * 2 + 5)

    const result = await deleteVocabCards(
      client((requested, call) => (call === 2 ? 'error' : requested), () => []),
      { deckId: 'd1', vocabItemIds: all },
    )

    assert.equal(requests.length, 3)
    assert.deepEqual(result, { deletedIds: all, error: null })
  })

  it('counts words already gone, so a second try does not say they could not be deleted', async () => {
    const result = await deleteVocabCards(client(() => [], () => []), { deckId: 'd1', vocabItemIds: ['a'] })

    assert.deepEqual(result, { deletedIds: ['a'], error: null })
  })

  it('says it does not know when the connection is still down', async () => {
    const offline = () => client(() => 'error', () => 'error')

    const one = await deleteVocabCards(offline(), { deckId: 'd1', vocabItemIds: ['a'] })
    const two = await deleteVocabCards(offline(), { deckId: 'd1', vocabItemIds: ['a', 'b'] })

    assert.deepEqual(one.deletedIds, [])
    assert.equal(
      one.error,
      'Chưa biết từ đã được xóa hay chưa vì không nhận được trả lời. Tải lại trang để kiểm tra.',
    )
    assert.match(two.error ?? '', /^Chưa biết 2 từ đã được xóa hay chưa/)
  })

  it('keeps the count of earlier batches when a later one cannot be checked', async () => {
    const all = ids(VOCAB_DELETE_BATCH_SIZE + 5)

    const result = await deleteVocabCards(
      client((requested, call) => (call === 2 ? 'error' : requested), () => 'error'),
      { deckId: 'd1', vocabItemIds: all },
    )

    assert.equal(result.deletedIds.length, VOCAB_DELETE_BATCH_SIZE)
    assert.equal(
      result.error,
      `Đã xóa ${VOCAB_DELETE_BATCH_SIZE} từ. Chưa biết 5 từ còn lại đã được xóa hay chưa vì không nhận được trả lời. Tải lại trang để kiểm tra.`,
    )
  })
})

describe('vocabDeleteConfirmMessage', () => {
  it('names one word and says its progress goes and cannot come back', () => {
    const message = vocabDeleteConfirmMessage(['talo'], false)

    assert.match(message, /^Xóa từ «talo»\?/)
    assert.match(message, /Tiến độ học của từ này cũng bị xóa\. Không thể hoàn tác\./)
    assert.doesNotMatch(message, /công khai/)
  })

  it('names a few words, and only counts many', () => {
    assert.match(vocabDeleteConfirmMessage(['talo', 'kissa'], false), /^Xóa 2 từ: «talo», «kissa»\?/)
    assert.match(vocabDeleteConfirmMessage(ids(6), false), /^Xóa 6 từ đã chọn\?/)
  })

  it('warns that other people lose the word too when the deck is shared', () => {
    assert.ok(vocabDeleteConfirmMessage(['talo'], true).includes(VOCAB_DELETE_SHARED_WARNING))
  })
})
