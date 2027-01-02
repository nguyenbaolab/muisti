import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import {
  STALE_EXERCISE_COOLDOWN_UNTIL,
  updateVocabCard,
  validateVocabCardEdit,
  type VocabCardUpdateClient,
} from './vocabCardEdit.ts'
import { vi } from '../i18n/vi'

type Call = { method: string; args: unknown[] }
type Result = { data?: unknown; error?: { message: string } | null }

function fakeClient(
  result: Result,
  tableResults: Record<string, Result> = {},
): { client: VocabCardUpdateClient; calls: Call[] } {
  const calls: Call[] = []
  let currentTable = ''

  function builder(): unknown {
    const proxy: unknown = new Proxy(
      {},
      {
        get(_target, prop) {
          if (prop === 'then') {
            const tableResult = tableResults[currentTable] ?? result
            return (resolve: (value: Result) => void) => resolve(tableResult)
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
      currentTable = table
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
      ['from', 'update', 'eq', 'eq', 'select', 'maybeSingle', 'from', 'update', 'eq'],
    )
    assert.deepEqual(calls[0]?.args, ['vocab_items'])
    assert.deepEqual(calls[1]?.args, [{ finnish_word: 'talo', translation: 'house' }])
    assert.deepEqual(calls[2]?.args, ['id', 'card-1'])
    assert.deepEqual(calls[3]?.args, ['deck_id', 'deck-1'])
    assert.deepEqual(calls[6]?.args, ['generated_exercises'])
    assert.deepEqual(calls[7]?.args, [{ cooldown_until: STALE_EXERCISE_COOLDOWN_UNTIL }])
    assert.deepEqual(calls[8]?.args, ['vocab_item_id', 'card-1'])
    assert.equal(
      calls.some((call) => call.args[0] === 'user_vocab_progress'),
      false,
    )
  })

  it('retires cached Level 2 exercises after a successful card update', async () => {
    const { client, calls } = fakeClient({ data: { id: 'card-1' }, error: null })

    const result = await updateVocabCard(client, {
      deckId: 'deck-1',
      vocabItemId: 'card-1',
      finnishWord: 'koti',
      translation: 'home',
      existing,
    })

    assert.equal(result.error, null)
    assert.equal(
      calls.some(
        (call) =>
          call.method === 'update' &&
          JSON.stringify(call.args[0]) ===
            JSON.stringify({ cooldown_until: STALE_EXERCISE_COOLDOWN_UNTIL }),
      ),
      true,
    )
  })

  it('returns saved fields and a cache error when retiring exercises fails after the card write', async () => {
    const { client, calls } = fakeClient(
      { data: { id: 'card-1' }, error: null },
      { generated_exercises: { data: null, error: { message: 'permission denied' } } },
    )

    const result = await updateVocabCard(client, {
      deckId: 'deck-1',
      vocabItemId: 'card-1',
      finnishWord: 'koti',
      translation: 'home',
      existing,
    })

    assert.equal(result.error, vi.card.cacheFailed)
    assert.deepEqual(result.fields, { finnishWord: 'koti', translation: 'home' })
    assert.equal(
      calls.some((call) => call.args[0] === 'generated_exercises'),
      true,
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

    assert.equal(result.error, vi.card.saveFailed)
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

    assert.equal(result.error, vi.card.saveFailed)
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
    assert.match(rowSource, /common\.cancel/)
    assert.match(rowSource, /common\.save\b/)
    assert.match(rowSource, /Escape/)
    assert.match(rowSource, /isComposing/)
    assert.match(rowSource, /readOnly=\{saving\}/)
    assert.match(rowSource, /wrap-anywhere/)
    assert.doesNotMatch(rowSource, /break-all/)
    assert.match(rowSource, /colSpan=\{3\}/)
    assert.match(detailSource, /w-\[4rem\]/)
    assert.match(detailSource, /if \(result\.fields\)/)
    assert.doesNotMatch(previewSource, /updateVocabCard/)
    assert.doesNotMatch(previewSource, /VocabCardRow/)
    assert.doesNotMatch(editSource, /updateVocabCard/)
    assert.doesNotMatch(editSource, /vocab_items/)
  })

  it('worker fallback skips exercises retired after a card edit', () => {
    const workerSource = read('../../worker/index.ts')
    assert.match(workerSource, /STALE_EXERCISE_COOLDOWN_UNTIL/)
    assert.match(workerSource, /cooldown_until\.neq\.\$\{STALE_EXERCISE_COOLDOWN_UNTIL\}/)
    assert.match(workerSource, /isRetiredExercise/)
  })
})
