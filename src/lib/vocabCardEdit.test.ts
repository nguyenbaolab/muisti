import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import {
  updateVocabCard,
  validateVocabCardEdit,
  VOCAB_CARD_SAVE_FAILED,
  type VocabCardUpdateClient,
} from './vocabCardEdit.ts'

type Call = { method: string; args: unknown[] }
type Result = { data?: unknown; error?: { message: string } | null }

function fakeClient(result: Result): { client: VocabCardUpdateClient; calls: Call[] } {
  const calls: Call[] = []

  function builder(): unknown {
    const proxy: unknown = new Proxy(
      {},
      {
        get(_target, prop) {
          if (prop === 'then') {
            return (resolve: (value: Result) => void) => resolve(result)
          }
          return (...args: unknown[]) => {
            calls.push({ method: String(prop), args })
            return proxy
          }
        },
      },
    )
    return proxy
  }

  const client = {
    from(table: string) {
      calls.push({ method: 'from', args: [table] })
      return builder()
    },
  } as unknown as VocabCardUpdateClient

  return { client, calls }
}

const existing = [
  { id: 'card-1', finnish_word: 'talo' },
  { id: 'card-2', finnish_word: 'kissa' },
]

describe('validateVocabCardEdit', () => {
  it('trims both fields and accepts a unique Finnish word', () => {
    const result = validateVocabCardEdit({
      finnishWord: '  koira  ',
      translation: '  dog  ',
      vocabItemId: 'card-1',
      existing,
    })

    assert.equal(result.error, null)
    assert.deepEqual(result.fields, { finnishWord: 'koira', translation: 'dog' })
  })

  it('rejects empty or whitespace-only word and meaning', () => {
    assert.equal(
      validateVocabCardEdit({
        finnishWord: '   ',
        translation: 'house',
        vocabItemId: 'card-1',
        existing,
      }).error,
      'Thiếu từ tiếng Phần Lan.',
    )
    assert.equal(
      validateVocabCardEdit({
        finnishWord: 'talo',
        translation: '',
        vocabItemId: 'card-1',
        existing,
      }).error,
      'Thiếu nghĩa.',
    )
  })

  it('rejects a semicolon in the Finnish word, matching upload parsing', () => {
    const result = validateVocabCardEdit({
      finnishWord: 'talo;house',
      translation: 'house',
      vocabItemId: 'card-1',
      existing,
    })
    assert.equal(result.error, 'Từ tiếng Phần Lan không được chứa dấu ;')
  })

  it('rejects a duplicate Finnish word in the same deck, ignoring case', () => {
    const result = validateVocabCardEdit({
      finnishWord: 'Kissa',
      translation: 'cat',
      vocabItemId: 'card-1',
      existing,
    })
    assert.equal(result.error, 'Từ «Kissa» đã có trong deck.')
  })

  it('allows keeping the same Finnish word on the card being edited', () => {
    const result = validateVocabCardEdit({
      finnishWord: 'Talo',
      translation: 'a house',
      vocabItemId: 'card-1',
      existing,
    })
    assert.equal(result.error, null)
    assert.deepEqual(result.fields, { finnishWord: 'Talo', translation: 'a house' })
  })
})

describe('updateVocabCard', () => {
  it('does not write when validation fails', async () => {
    const { client, calls } = fakeClient({ data: { id: 'card-1' }, error: null })

    const result = await updateVocabCard(client, {
      deckId: 'deck-1',
      vocabItemId: 'card-1',
      finnishWord: '  ',
      translation: 'house',
      existing,
    })

    assert.equal(result.error, 'Thiếu từ tiếng Phần Lan.')
    assert.equal(result.fields, null)
    assert.equal(calls.length, 0)
  })

  it('updates the existing vocab_items row in place and does not touch progress', async () => {
    const { client, calls } = fakeClient({ data: { id: 'card-1' }, error: null })

    const result = await updateVocabCard(client, {
      deckId: 'deck-1',
      vocabItemId: 'card-1',
      finnishWord: '  talo  ',
      translation: '  house  ',
      existing,
    })

    assert.equal(result.error, null)
    assert.deepEqual(result.fields, { finnishWord: 'talo', translation: 'house' })
    assert.deepEqual(
      calls.map((call) => call.method),
      ['from', 'update', 'eq', 'eq', 'select', 'maybeSingle'],
    )
    assert.deepEqual(calls[0]?.args, ['vocab_items'])
    assert.deepEqual(calls[1]?.args, [{ finnish_word: 'talo', translation: 'house' }])
    assert.deepEqual(calls[2]?.args, ['id', 'card-1'])
    assert.deepEqual(calls[3]?.args, ['deck_id', 'deck-1'])
    assert.equal(
      calls.some((call) => call.args[0] === 'user_vocab_progress'),
      false,
    )
  })

  it('returns a save error when RLS or the database rejects the write', async () => {
    const { client } = fakeClient({ data: null, error: { message: 'permission denied' } })

    const result = await updateVocabCard(client, {
      deckId: 'deck-1',
      vocabItemId: 'card-1',
      finnishWord: 'talo',
      translation: 'house',
      existing,
    })

    assert.equal(result.error, VOCAB_CARD_SAVE_FAILED)
    assert.equal(result.fields, null)
  })

  it('returns a save error when no row is updated', async () => {
    const { client } = fakeClient({ data: null, error: null })

    const result = await updateVocabCard(client, {
      deckId: 'deck-1',
      vocabItemId: 'card-1',
      finnishWord: 'talo',
      translation: 'house',
      existing,
    })

    assert.equal(result.error, VOCAB_CARD_SAVE_FAILED)
    assert.equal(result.fields, null)
  })
})

describe('deck card edit wiring', () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

  it('DeckDetailPage edits cards in place and keeps preview/edit metadata read-only for words', () => {
    const detailSource = read('../pages/DeckDetailPage.tsx')
    const rowSource = read('../components/VocabCardRow.tsx')
    const previewSource = read('../pages/DeckPreviewPage.tsx')
    const editSource = read('../pages/EditDeckPage.tsx')

    assert.match(detailSource, /VocabCardRow/)
    assert.match(detailSource, /updateVocabCard/)
    assert.match(rowSource, /Hủy/)
    assert.match(rowSource, /Lưu/)
    assert.match(rowSource, /Escape/)
    assert.doesNotMatch(previewSource, /updateVocabCard/)
    assert.doesNotMatch(previewSource, /VocabCardRow/)
    assert.doesNotMatch(editSource, /updateVocabCard/)
    assert.doesNotMatch(editSource, /vocab_items/)
  })
})
