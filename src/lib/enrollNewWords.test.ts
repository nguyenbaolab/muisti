import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { enrollNewWords, newWordOrder } from './enrollNewWords.ts'
import type { NewWordProgressRow } from './newWords.ts'
import { vi } from '../i18n/vi'

type Client = Parameters<typeof enrollNewWords>[0]

type Fake = {
  poolSize?: number
  progress?: (NewWordProgressRow & { vocab_item_id: string })[]
  vocabCount?: number
  insertError?: { code: string; message: string }
}

function fakeClient(fake: Fake) {
  const inserted: Record<string, unknown>[] = []
  const tables: string[] = []
  const client = {
    // No saved number: the default applies.
    rpc: () => Promise.resolve({ data: [], error: null }),
    from(table: string) {
      tables.push(table)
      const result =
        table === 'decks'
          ? { data: { active_pool_size: fake.poolSize ?? 20 }, error: null }
          : table === 'study_log'
            ? { data: [], error: null }
            : table === 'vocab_items'
            ? {
                data: Array.from({ length: fake.vocabCount ?? 100 }, (_, i) => ({ id: `w${i}` })),
                error: null,
              }
            : { data: fake.progress ?? [], error: null }
      const builder = {
        select: () => builder,
        eq: () => builder,
        single: () => builder,
        insert: (rows: Record<string, unknown>[]) => {
          if (!fake.insertError) inserted.push(...rows)
          return Promise.resolve({ error: fake.insertError ?? null })
        },
        then: (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve),
      }
      return builder
    },
  } as unknown as Client
  return { client, inserted, tables }
}

const args = {
  userId: 'u1',
  deckId: 'd1',
  todayIso: '2026-12-30',
  now: new Date('2026-12-30T10:00:00Z'),
}

function started(count: number, intervalDays: number) {
  return Array.from({ length: count }, (_, i) => ({
    vocab_item_id: `w${i}`,
    interval_days: intervalDays,
    due_date: '2027-02-01',
    review_count: 3,
    last_reviewed_at: '2026-12-01T10:00:00Z',
  }))
}

describe('newWordOrder', () => {
  const ids = Array.from({ length: 50 }, (_, i) => `w${i}`)

  it('is the same however the ids arrive, and different between users', () => {
    assert.deepEqual(newWordOrder('u1', [...ids].reverse()), newWordOrder('u1', ids))
    assert.notDeepEqual(newWordOrder('u2', ids), newWordOrder('u1', ids))
    assert.notDeepEqual(newWordOrder('u1', ids), ids)
  })
})

describe('enrollNewWords', () => {
  it('enrolls a first batch of the pool size, due today', async () => {
    const { client, inserted } = fakeClient({ poolSize: 25 })
    const result = await enrollNewWords(client, args)
    assert.deepEqual(result, { fatalError: null, enrolledCount: 25 })
    assert.equal(inserted.length, 25)
    const { vocab_item_id, ...first } = inserted[0]
    const all = Array.from({ length: 100 }, (_, i) => `w${i}`)
    assert.equal(vocab_item_id, newWordOrder('u1', all)[0])
    assert.deepEqual(first, {
      user_id: 'u1',
      ease_factor: 2.5,
      interval_days: 0,
      due_date: '2026-12-30',
      review_count: 0,
    })
  })

  it('adds up to 7 words that are not started yet, and leaves existing rows alone', async () => {
    const { client, inserted } = fakeClient({ progress: started(20, 8) })
    const result = await enrollNewWords(client, args)
    assert.equal(result.enrolledCount, 7)
    const ids = inserted.map((row) => row.vocab_item_id as string)
    assert.deepEqual(
      ids,
      newWordOrder('u1', Array.from({ length: 80 }, (_, i) => `w${20 + i}`)).slice(0, 7),
    )
  })

  it('writes nothing and names the pool when it is full', async () => {
    const { client, inserted } = fakeClient({ progress: started(20, 4) })
    const result = await enrollNewWords(client, args)
    assert.equal(result.enrolledCount, 0)
    assert.equal(inserted.length, 0)
    assert.deepEqual(result.block, { kind: 'pool', poolSize: 20, freeSlots: 0 })
  })

  it('says nothing about a full pool when no word is left to start', async () => {
    const { client } = fakeClient({ progress: started(20, 4), vocabCount: 20 })
    assert.deepEqual(await enrollNewWords(client, args), { fatalError: null, enrolledCount: 0 })
  })

  it('treats a unique violation as another tab having enrolled, anything else as fatal', async () => {
    const quiet = console.error
    console.error = () => {}
    try {
      const duplicate = fakeClient({ insertError: { code: '23505', message: 'dup' } })
      assert.deepEqual(await enrollNewWords(duplicate.client, args), {
        fatalError: null,
        enrolledCount: 0,
      })
      const denied = fakeClient({ insertError: { code: '42501', message: 'denied' } })
      assert.deepEqual(await enrollNewWords(denied.client, args), {
        fatalError: vi.newWords.enrollFailed,
        enrolledCount: 0,
      })
    } finally {
      console.error = quiet
    }
  })
})
