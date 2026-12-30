import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { loadLearningProgress } from './learningProgressData.ts'
import type { StudyLogClient } from './studyLog.ts'

type Call = { table: string; filters: [string, unknown][] }

function fakeClient(tables: Record<string, unknown[]>, failTable?: string) {
  const calls: Call[] = []
  const rpcCalls: [string, unknown][] = []
  const client = {
    from(table: string) {
      const call: Call = { table, filters: [] }
      calls.push(call)
      const builder = {
        select: () => builder,
        order: () => builder,
        eq: (column: string, value: unknown) => {
          call.filters.push([column, value])
          return builder
        },
        gte: (column: string, value: unknown) => {
          call.filters.push([`${column}>=`, value])
          return builder
        },
        range: (from: number, to: number) =>
          Promise.resolve(
            table === failTable
              ? { data: null, error: { message: 'boom' } }
              : { data: (tables[table] ?? []).slice(from, to + 1), error: null },
          ),
      }
      return builder
    },
    rpc(name: string, params: unknown) {
      rpcCalls.push([name, params])
      if (name === 'my_new_word_limits') {
        return Promise.resolve({ data: tables.my_new_word_limits ?? [], error: null })
      }
      return Promise.resolve({
        data: [{ log_date: '2026-12-29', word_count: 3, new_count: 1, review_count: 2 }],
        error: null,
      })
    },
  } as unknown as StudyLogClient
  return { client, calls, rpcCalls }
}

const tables = {
  decks: [{ id: 'd1', name: 'Ruoka', active_pool_size: 20, vocab_items: [{ count: 2000 }] }],
  user_vocab_progress: Array.from({ length: 1500 }, () => ({
    ease_factor: 2.5,
    interval_days: 30,
    due_date: '2027-02-01',
    review_count: 4,
    last_reviewed_at: null,
    vocab_items: { deck_id: 'd1' },
  })),
}

describe('loadLearningProgress', () => {
  it('asks only for the given user', async () => {
    const { client, calls, rpcCalls } = fakeClient(tables)
    await loadLearningProgress(client, 'u1', '2026-12-30')

    assert.deepEqual(rpcCalls, [
      ['study_log_days', { p_user_id: 'u1' }],
      // Answers for the caller only, by auth.uid().
      ['my_new_word_limits', undefined],
    ])
    for (const call of calls) {
      const owner = call.table === 'decks' ? 'owner_id' : 'user_id'
      assert.ok(
        call.filters.some(([column, value]) => column === owner && value === 'u1'),
        `${call.table} is filtered by ${owner}`,
      )
    }
    const log = calls.find((call) => call.table === 'study_log')
    assert.deepEqual(log?.filters[1], ['log_date>=', '2026-12-02'])
  })

  it('forecasts with the number that applies from tomorrow', async () => {
    const word = (dueDate: string) => ({
      ease_factor: 2.5,
      interval_days: 30,
      due_date: dueDate,
      review_count: 4,
      last_reviewed_at: '2026-12-20T10:00:00Z',
      vocab_items: { deck_id: 'd1' },
    })
    const lastStart = async (saved: unknown[]) => {
      const { client } = fakeClient({
        decks: [{ id: 'd1', name: 'Ruoka', active_pool_size: 30, vocab_items: [{ count: 100 }] }],
        user_vocab_progress: Array.from({ length: 10 }, () => word('2027-03-01')),
        study_log: Array.from({ length: 14 }, (_, i) => ({
          deck_id: 'd1',
          log_date: `2026-12-${16 + i}`,
          label: 'new',
        })),
        my_new_word_limits: saved,
      })
      const result = await loadLearningProgress(client, 'u1', '2026-12-30')
      const { allStarted } = result.decks[0]
      if (allStarted.kind !== 'date') assert.fail('should have a date')
      return allStarted.date
    }
    const byDefault = await lastStart([])
    const savedToday = await lastStart([{ deck_id: 'd1', today_words: 7, next_words: 2 }])
    const inForce = await lastStart([{ deck_id: 'd1', today_words: 2, next_words: 2 }])
    assert.ok(savedToday > byDefault)
    assert.equal(savedToday, inForce)
  })

  it('reads past the 1000-row page limit', async () => {
    const { client } = fakeClient(tables)
    const result = await loadLearningProgress(client, 'u1', '2026-12-30')
    assert.equal(result.decks[0].started, 1500)
    assert.deepEqual(result.totals.last7, { newWords: 1, reviews: 2 })
  })

  it('refuses an empty user id and passes database errors on', async () => {
    const { client, rpcCalls } = fakeClient(tables)
    await assert.rejects(loadLearningProgress(client, '', '2026-12-30'), /user id/)
    assert.equal(rpcCalls.length, 0)
    await assert.rejects(
      loadLearningProgress(fakeClient(tables, 'study_log').client, 'u1', '2026-12-30'),
      /boom/,
    )
  })
})
