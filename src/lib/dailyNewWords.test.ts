/*
 * Reading and saving a learner's daily number. When a saved number takes force is decided by the
 * database; supabase/tests/daily_new_words.sql checks that on a real Postgres.
 */
import assert from 'node:assert/strict'
import { after, afterEach, describe, it, mock } from 'node:test'
import {
  DAILY_NEW_WORDS_SAVE_ERROR,
  dailyNewWordsMessage,
  loadDailyNewWords,
  newWordBlockMessage,
  saveDailyNewWords,
} from './dailyNewWords.ts'

type Client = Parameters<typeof saveDailyNewWords>[0]

function fakeTable(result: { data: unknown; error: unknown }) {
  const writes: { table: string; row: unknown; options: unknown }[] = []
  const client = {
    from(table: string) {
      const builder = {
        upsert: (row: unknown, options: unknown) => {
          writes.push({ table, row, options })
          return builder
        },
        select: () => builder,
        single: async () => result,
      }
      return builder
    },
  } as unknown as Client
  return { client, writes }
}

const args = { userId: 'u1', deckId: 'd1', words: 10 }
const originalZone = process.env.TZ
const quiet = console.error

afterEach(() => {
  mock.timers.reset()
  console.error = quiet
})
after(() => {
  if (originalZone === undefined) delete process.env.TZ
  else process.env.TZ = originalZone
})

describe('saveDailyNewWords', () => {
  const stored = { data: { words_per_day: 10, previous_words_per_day: 7 }, error: null }

  it('sends the number and whose it is, and no time of its own', async () => {
    const { client, writes } = fakeTable(stored)
    await saveDailyNewWords(client, args)
    assert.deepEqual(writes, [
      {
        table: 'deck_new_word_settings',
        row: { user_id: 'u1', deck_id: 'd1', words_per_day: 10 },
        options: { onConflict: 'user_id,deck_id' },
      },
    ])
  })

  it('reports the old number for today whatever the device clock and time zone say', async () => {
    for (const [zone, clock] of [
      ['Europe/Helsinki', '2027-01-10T12:00:00Z'],
      ['America/Los_Angeles', '2030-05-05T03:00:00Z'],
      ['Pacific/Kiritimati', '2001-01-01T23:59:00Z'],
    ]) {
      process.env.TZ = zone
      mock.timers.reset()
      mock.timers.enable({ apis: ['Date'], now: Date.parse(clock) })
      assert.deepEqual(await saveDailyNewWords(fakeTable(stored).client, args), {
        error: null,
        saved: { today: 7, next: 10 },
      })
    }
  })

  it('refuses a number outside 1 to 20 without writing', async () => {
    const { client, writes } = fakeTable(stored)
    for (const words of [0, -3, 21, 1000, 2.5, Number.NaN]) {
      const result = await saveDailyNewWords(client, { ...args, words })
      assert.equal(result.error, 'Chọn số nguyên từ 1 đến 20.', String(words))
    }
    assert.equal(writes.length, 0)
    for (const words of [1, 20]) {
      assert.equal((await saveDailyNewWords(client, { ...args, words })).error, null)
    }
  })

  it('says so when the database refuses', async () => {
    console.error = () => {}
    const { client } = fakeTable({ data: null, error: { message: 'denied' } })
    assert.deepEqual(await saveDailyNewWords(client, args), { error: DAILY_NEW_WORDS_SAVE_ERROR })
  })
})

describe('loadDailyNewWords', () => {
  const rpc = (result: { data: unknown; error: unknown }) =>
    ({ rpc: async () => result }) as unknown as Parameters<typeof loadDailyNewWords>[0]

  it("maps the server's today and tomorrow numbers by deck", async () => {
    const { limits, error } = await loadDailyNewWords(
      rpc({ data: [{ deck_id: 'd1', today_words: 7, next_words: 10 }], error: null }),
    )
    assert.equal(error, null)
    assert.deepEqual([...limits], [['d1', { today: 7, next: 10 }]])
  })

  it('treats a missing function as nothing saved, and passes other errors on', async () => {
    for (const code of ['PGRST202', '42883']) {
      const result = await loadDailyNewWords(rpc({ data: null, error: { code, message: 'x' } }))
      assert.equal(result.error, null)
      assert.equal(result.limits.size, 0)
    }
    const failed = await loadDailyNewWords(
      rpc({ data: null, error: { code: '57014', message: 'timeout' } }),
    )
    assert.equal(failed.error?.message, 'timeout')
  })
})

describe('copy', () => {
  it('states both numbers', () => {
    assert.equal(dailyNewWordsMessage({ today: 7, next: 10 }), 'Hôm nay: 7 từ. Từ ngày mai: 10 từ.')
  })

  it('explains each way the number is held back', () => {
    assert.equal(
      newWordBlockMessage({ kind: 'backlog', dueCount: 31 }, 'now'),
      'Chưa thêm từ mới vì đang có 31 từ đến hạn (hơn 30). Ôn bớt thì từ mới sẽ được thêm lại.',
    )
    assert.equal(
      newWordBlockMessage({ kind: 'pool', poolSize: 10, freeSlots: 0 }, 'now'),
      'Chưa thêm được từ mới vì số từ học cùng lúc (10) đã đầy. Từ có lịch ôn xa hơn sẽ nhường chỗ.',
    )
    assert.equal(
      newWordBlockMessage({ kind: 'pool', poolSize: 10, freeSlots: 3 }, 'session'),
      'Phiên này: chỉ thêm được 3 từ mới vì số từ học cùng lúc (10) chỉ còn chừng đó chỗ.',
    )
  })
})
