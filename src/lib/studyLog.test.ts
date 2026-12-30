import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import type { StudyLogEntry } from '../types/database.ts'
import {
  createStudyLog,
  entriesToPracticeLines,
  isLoggableVocabItemId,
  labelForReviewCount,
  StudyLogError,
  type StudyLogClient,
} from './studyLog.ts'

const UUID_A = '11111111-1111-4111-8111-111111111111'
const UUID_B = '22222222-2222-4222-8222-222222222222'
const ME = '99999999-9999-4999-8999-999999999999'

type Call = { method: string; args: unknown[] }
type Result = { data?: unknown; error?: { code?: string; message: string } | null }

/** Fake Supabase client: records the query-builder chain and resolves with a canned result. */
function fakeClient(
  opts: { result?: Result | ((calls: Call[]) => Result); user?: { id: string } | null } = {},
) {
  const calls: Call[] = []
  const fallback: Result = { data: [], error: null }
  const resultFor = () =>
    typeof opts.result === 'function' ? opts.result(calls) : (opts.result ?? fallback)

  function builder(): unknown {
    const proxy: unknown = new Proxy(
      {},
      {
        get(_target, prop) {
          if (prop === 'then') {
            return (resolve: (value: Result) => void) => resolve(resultFor())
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
    rpc(fn: string, params?: unknown) {
      calls.push({ method: 'rpc', args: [fn, params] })
      return builder()
    },
    auth: {
      async getUser() {
        const user = opts.user === undefined ? { id: ME } : opts.user
        return user
          ? { data: { user }, error: null }
          : { data: { user: null }, error: { message: 'no session' } }
      },
    },
  } as unknown as StudyLogClient

  return { client, calls }
}

const noop = () => {}
function silenceConsoleError<T>(fn: () => Promise<T>): Promise<T> {
  const original = console.error
  console.error = noop
  return fn().finally(() => {
    console.error = original
  })
}

function entry(partial: Partial<StudyLogEntry>): StudyLogEntry {
  return {
    id: 'e1',
    user_id: ME,
    vocab_item_id: UUID_A,
    deck_id: 'd1',
    finnish_word: 'talo',
    translation: 'house',
    deck_name: 'Deck',
    label: 'new',
    log_date: '2026-12-19',
    created_at: '2026-12-19T10:00:00Z',
    ...partial,
  }
}

describe('labelForReviewCount', () => {
  it('first time learning is new, later scheduled reviews are review', () => {
    assert.equal(labelForReviewCount(0), 'new')
    assert.equal(labelForReviewCount(1), 'review')
    assert.equal(labelForReviewCount(12), 'review')
  })
})

describe('logCard', () => {
  it('upserts the card with its label, ignoring same-day duplicates', async () => {
    const { client, calls } = fakeClient({ result: { error: null } })
    const log = createStudyLog(client)

    assert.deepEqual(await log.logCard(UUID_A, 'new'), { logged: true })

    assert.deepEqual(calls, [
      { method: 'from', args: ['study_log'] },
      {
        method: 'upsert',
        args: [
          { vocab_item_id: UUID_A, label: 'new' },
          { onConflict: 'user_id,vocab_item_id,log_date', ignoreDuplicates: true },
        ],
      },
    ])
  })

  it('does not send client-controlled user, day or snapshot fields', async () => {
    const { client, calls } = fakeClient({ result: { error: null } })
    await createStudyLog(client).logCard(UUID_B, 'review')
    const row = calls.find((c) => c.method === 'upsert')?.args[0] as Record<string, unknown>
    assert.deepEqual(Object.keys(row).sort(), ['label', 'vocab_item_id'])
  })

  it('never writes words from the free file practice (ids like "file-3")', async () => {
    const { client, calls } = fakeClient({ result: { error: null } })
    const log = createStudyLog(client)

    for (const id of ['file-0', 'file-3', '', 'abc', '123']) {
      const result = await log.logCard(id, 'new')
      assert.equal(result.logged, false)
    }
    assert.equal(calls.length, 0, 'no database call may be made for non-deck cards')
  })

  it('treats a unique violation as already logged', async () => {
    const { client } = fakeClient({ result: { error: { code: '23505', message: 'duplicate' } } })
    assert.deepEqual(await createStudyLog(client).logCard(UUID_A, 'review'), { logged: true })
  })

  it('reports other failures without throwing', async () => {
    const { client } = fakeClient({ result: { error: { code: '42501', message: 'denied' } } })
    const result = await silenceConsoleError(() => createStudyLog(client).logCard(UUID_A, 'new'))
    assert.deepEqual(result, { logged: false, reason: 'denied' })
  })

  it('swallows thrown errors (network down) so studying is never blocked', async () => {
    const client = {
      from() {
        throw new Error('network down')
      },
    } as unknown as StudyLogClient
    const result = await silenceConsoleError(() => createStudyLog(client).logCard(UUID_A, 'new'))
    assert.deepEqual(result, { logged: false, reason: 'network down' })
  })
})

describe('isLoggableVocabItemId', () => {
  it('accepts uuids only', () => {
    assert.equal(isLoggableVocabItemId(UUID_A), true)
    assert.equal(isLoggableVocabItemId('file-1'), false)
  })
})

describe('listDays', () => {
  it('calls the day RPC with the user filter and maps counts to numbers', async () => {
    const { client, calls } = fakeClient({
      result: {
        data: [
          { log_date: '2026-12-19', word_count: '5', new_count: 3, review_count: '2' },
          { log_date: '2026-12-18', word_count: 1, new_count: 0, review_count: 1 },
        ],
      },
    })
    const days = await createStudyLog(client).listDays(ME)
    assert.deepEqual(calls, [{ method: 'rpc', args: ['study_log_days', { p_user_id: ME }] }])
    assert.deepEqual(days, [
      { date: '2026-12-19', word_count: 5, new_count: 3, review_count: 2 },
      { date: '2026-12-18', word_count: 1, new_count: 0, review_count: 1 },
    ])
  })

  it('passes null for everybody', async () => {
    const { client, calls } = fakeClient({ result: { data: null } })
    assert.deepEqual(await createStudyLog(client).listDays(null), [])
    assert.deepEqual(calls[0].args, ['study_log_days', { p_user_id: null }])
  })

  it('throws StudyLogError on failure', async () => {
    const { client } = fakeClient({ result: { error: { message: 'boom' } } })
    await assert.rejects(createStudyLog(client).listDays(null), StudyLogError)
  })
})

describe('listEntries', () => {
  it('filters by day and user, oldest first', async () => {
    const { client, calls } = fakeClient({ result: { data: [entry({})] } })
    const entries = await createStudyLog(client).listEntries('2026-12-19', UUID_B)
    assert.equal(entries.length, 1)
    assert.deepEqual(
      calls.map((c) => [c.method, ...c.args]),
      [
        ['from', 'study_log'],
        ['select', calls[1].args[0]],
        ['eq', 'log_date', '2026-12-19'],
        ['eq', 'user_id', UUID_B],
        ['order', 'created_at', { ascending: true }],
        ['order', 'id', { ascending: true }],
        ['range', 0, 999],
      ],
    )
  })

  it('reads every page when a day has more rows than the server limit', async () => {
    const rows = (n: number, start: number) =>
      Array.from({ length: n }, (_, i) => entry({ id: `e${start + i}` }))
    const { client, calls } = fakeClient({
      result: (made) => {
        const range = made.filter((c) => c.method === 'range').at(-1)?.args as number[]
        // 2500 rows in total: pages of 1000, 1000, 500.
        return { data: rows(Math.min(1000, 2500 - range[0]), range[0]) }
      },
    })
    const entries = await createStudyLog(client).listEntries('2026-12-19', null)
    assert.equal(entries.length, 2500)
    assert.equal(entries[2499].id, 'e2499')
    assert.deepEqual(
      calls.filter((c) => c.method === 'range').map((c) => c.args),
      [
        [0, 999],
        [1000, 1999],
        [2000, 2999],
      ],
    )
  })

  it('stops after one request when the last page is shorter than a full page', async () => {
    const { client, calls } = fakeClient({ result: { data: [entry({})] } })
    await createStudyLog(client).listEntries('2026-12-19', null)
    assert.equal(calls.filter((c) => c.method === 'range').length, 1)
  })

  it('throws StudyLogError when a page fails', async () => {
    const { client } = fakeClient({ result: { error: { message: 'boom' } } })
    await assert.rejects(createStudyLog(client).listEntries('2026-12-19', null), StudyLogError)
  })

  it('does not filter by user when showing everybody', async () => {
    const { client, calls } = fakeClient({ result: { data: [] } })
    await createStudyLog(client).listEntries('2026-12-19', null)
    assert.equal(calls.filter((c) => c.method === 'eq' && c.args[0] === 'user_id').length, 0)
  })

  it('rejects malformed dates before querying', async () => {
    const { client, calls } = fakeClient()
    await assert.rejects(createStudyLog(client).listEntries('19.12.2026', null), StudyLogError)
    await assert.rejects(createStudyLog(client).listEntries('2026-02-30', null), StudyLogError)
    assert.equal(calls.length, 0)
  })
})

describe('listUsers', () => {
  it('returns the RPC rows', async () => {
    const rows = [{ user_id: ME, display_name: 'me' }]
    const { client, calls } = fakeClient({ result: { data: rows } })
    assert.deepEqual(await createStudyLog(client).listUsers(), rows)
    assert.equal(calls[0].args[0], 'study_log_users')
  })

  it('never exposes an email even if the backend sent one', async () => {
    const { client } = fakeClient({
      result: { data: [{ user_id: ME, display_name: 'me', email: 'me@example.test' }] },
    })
    const users = await createStudyLog(client).listUsers()
    assert.deepEqual(users, [{ user_id: ME, display_name: 'me' }])
  })
})

describe('today words of the signed-in user', () => {
  it('queries only the caller and only the Helsinki "today"', async () => {
    const { client, calls } = fakeClient({ result: { data: [] } })
    // 22:30Z on Dec 31 is already Jan 1 in Helsinki.
    const log = createStudyLog(client, { now: () => new Date('2026-12-31T22:30:00Z') })
    await log.listOwnEntries(log.today())
    const eqs = calls.filter((c) => c.method === 'eq').map((c) => [c.args[0], c.args[1]])
    assert.deepEqual(eqs, [
      ['log_date', '2027-01-01'],
      ['user_id', ME],
    ])
  })

  it('today() follows Helsinki time around midnight and DST', () => {
    const { client } = fakeClient()
    const at = (iso: string) => createStudyLog(client, { now: () => new Date(iso) }).today()
    assert.equal(at('2026-03-28T21:59:59Z'), '2026-03-28')
    assert.equal(at('2026-03-28T22:00:00Z'), '2026-03-29')
    assert.equal(at('2026-10-25T21:59:59Z'), '2026-10-25')
    assert.equal(at('2026-10-25T22:00:00Z'), '2026-10-26')
  })

  it('throws when nobody is signed in', async () => {
    const { client } = fakeClient({ user: null })
    await assert.rejects(createStudyLog(client).listOwnEntries('2026-12-19'), StudyLogError)
  })

  it('turns entries into practice lines, dropping duplicates', async () => {
    const { client } = fakeClient({
      result: {
        data: [
          entry({ id: 'a', finnish_word: 'talo', translation: 'house' }),
          entry({ id: 'b', finnish_word: 'Talo ', translation: 'House', deck_name: 'Other deck' }),
          entry({ id: 'c', finnish_word: 'kissa', translation: 'cat', label: 'review' }),
        ],
      },
    })
    const lines = await createStudyLog(client).listOwnPracticeLines('2026-12-19')
    assert.deepEqual(lines, [
      { lineNumber: 1, finnishWord: 'talo', translation: 'house' },
      { lineNumber: 2, finnishWord: 'kissa', translation: 'cat' },
    ])
  })
})

describe('own words of a chosen Helsinki day', () => {
  function dateAwareClient() {
    return fakeClient({
      result: (calls) => {
        const date = calls.filter((c) => c.method === 'eq' && c.args[0] === 'log_date').at(-1)
          ?.args[1]
        if (date === '2026-12-18') {
          return {
            data: [
              entry({
                id: 'old',
                finnish_word: 'kirja',
                translation: 'book',
                log_date: '2026-12-18',
              }),
            ],
          }
        }
        if (date === '2026-12-31') {
          return {
            data: [
              entry({
                id: 'nye',
                finnish_word: 'yö',
                translation: 'night',
                log_date: '2026-12-31',
              }),
            ],
          }
        }
        return {
          data: [entry({ id: 'today', finnish_word: 'talo', translation: 'house' })],
        }
      },
    })
  }

  it('loads only the caller and only the requested day', async () => {
    const { client, calls } = dateAwareClient()
    const lines = await createStudyLog(client).listOwnPracticeLines('2026-12-18')
    const eqs = calls.filter((c) => c.method === 'eq').map((c) => [c.args[0], c.args[1]])
    assert.deepEqual(eqs, [
      ['log_date', '2026-12-18'],
      ['user_id', ME],
    ])
    assert.deepEqual(lines, [{ lineNumber: 1, finnishWord: 'kirja', translation: 'book' }])
  })

  it('changing the day loads that day\'s words, not the previous day', async () => {
    const log = createStudyLog(dateAwareClient().client)
    const first = await log.listOwnPracticeLines('2026-12-18')
    const second = await log.listOwnPracticeLines('2026-12-19')
    assert.deepEqual(first, [{ lineNumber: 1, finnishWord: 'kirja', translation: 'book' }])
    assert.deepEqual(second, [{ lineNumber: 1, finnishWord: 'talo', translation: 'house' }])
  })

  it('keeps a late-night Helsinki day on that calendar date, not UTC today', async () => {
    const { client, calls } = dateAwareClient()
    // 22:30Z on Dec 31 is already Jan 1 in Helsinki, but the chosen day is still Dec 31.
    const log = createStudyLog(client, { now: () => new Date('2026-12-31T22:30:00Z') })
    assert.equal(log.today(), '2027-01-01')
    const lines = await log.listOwnPracticeLines('2026-12-31')
    const eqs = calls.filter((c) => c.method === 'eq').map((c) => [c.args[0], c.args[1]])
    assert.deepEqual(eqs, [
      ['log_date', '2026-12-31'],
      ['user_id', ME],
    ])
    assert.deepEqual(lines, [{ lineNumber: 1, finnishWord: 'yö', translation: 'night' }])
  })

  it('today\'s helper still queries Helsinki today after midnight', async () => {
    const { client, calls } = fakeClient({ result: { data: [] } })
    const log = createStudyLog(client, { now: () => new Date('2026-12-31T22:30:00Z') })
    await log.listOwnPracticeLines(log.today())
    const eqs = calls.filter((c) => c.method === 'eq').map((c) => [c.args[0], c.args[1]])
    assert.deepEqual(eqs, [
      ['log_date', '2027-01-01'],
      ['user_id', ME],
    ])
  })

  it('rejects a malformed day before querying', async () => {
    const { client, calls } = fakeClient()
    await assert.rejects(createStudyLog(client).listOwnPracticeLines('18.12.2026'), StudyLogError)
    assert.equal(calls.length, 0)
  })

  it('entriesToPracticeLines of nothing is empty', () => {
    assert.deepEqual(entriesToPracticeLines([]), [])
  })
})

describe('free file practice stays out of the log', () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

  it('FilePracticePage does not import the study log or Supabase', () => {
    const source = read('../pages/FilePracticePage.tsx')
    assert.doesNotMatch(source, /studyLog/)
    assert.doesNotMatch(source, /lib\/supabase/)
  })

  it('Level 2 PracticePage does not write to the log (it never changes SRS)', () => {
    assert.doesNotMatch(read('../pages/PracticePage.tsx'), /studyLog/)
  })

  it('ReviewPage logs only from persistCard, which skips extra mode', () => {
    const source = read('../pages/ReviewPage.tsx')
    assert.equal(source.match(/studyLog\.logCard/g)?.length, 1)
    const persist = source.slice(source.indexOf('async function persistCard'))
    const guard = persist.indexOf('if (extraMode) return null')
    const logCall = persist.indexOf('studyLog.logCard')
    assert.ok(guard !== -1 && logCall > guard, 'logCard must come after the extra-mode early return')
    assert.ok(
      persist.indexOf("from('user_vocab_progress')") < logCall,
      'logging happens only after the SRS row is written',
    )
  })
})

describe('new words of today', () => {
  /** In-memory study_log with the table's one-row-per-card-per-day rule, for one signed-in user. */
  function memoryLog(seed: StudyLogEntry[] = []) {
    const rows = [...seed]
    let now = new Date('2026-12-19T10:00:00Z')
    const client = {
      auth: {
        async getUser() {
          return { data: { user: { id: ME } }, error: null }
        },
      },
      from() {
        const filters: [string, unknown][] = []
        const builder = {
          async upsert(row: { vocab_item_id: string; label: StudyLogEntry['label'] }) {
            const date = createStudyLog(client, { now: () => now }).today()
            const exists = rows.some(
              (r) => r.user_id === ME && r.vocab_item_id === row.vocab_item_id && r.log_date === date,
            )
            if (!exists) {
              rows.push(
                entry({
                  id: `e${rows.length}`,
                  vocab_item_id: row.vocab_item_id,
                  finnish_word: `word-${row.vocab_item_id.slice(0, 1)}`,
                  label: row.label,
                  log_date: date,
                }),
              )
            }
            return { error: null }
          },
          select: () => builder,
          eq(key: string, value: unknown) {
            filters.push([key, value])
            return builder
          },
          order: () => builder,
          range: () => builder,
          then(resolve: (value: Result) => void) {
            resolve({
              data: rows.filter((r) =>
                filters.every(([key, value]) => (r as unknown as Record<string, unknown>)[key] === value),
              ),
              error: null,
            })
          },
        }
        return builder
      },
    } as unknown as StudyLogClient
    const log = createStudyLog(client, { now: () => now })
    const words = async (date = log.today()) =>
      (await log.listOwnNewPracticeLines(date)).map((line) => line.finnishWord)
    return { log, words, setNow: (iso: string) => (now = new Date(iso)) }
  }

  it('gathers new words from every deck and leaves reviews out', async () => {
    const { words } = memoryLog([
      entry({ id: 'a', finnish_word: 'talo', translation: 'house', deck_id: 'd1' }),
      entry({ id: 'b', finnish_word: 'kissa', translation: 'cat', deck_id: 'd2' }),
      entry({ id: 'c', finnish_word: 'kirja', translation: 'book', label: 'review' }),
    ])
    assert.deepEqual(await words(), ['talo', 'kissa'])
  })

  it('keeps a new word that is reviewed again the same day', async () => {
    const { log, words, setNow } = memoryLog()
    await log.logCard(UUID_A, 'new')
    setNow('2026-12-19T15:00:00Z')
    await log.logCard(UUID_A, 'review')
    assert.deepEqual(await words(), ['word-1'])

    // The next day the same card is only a review.
    setNow('2026-12-20T10:00:00Z')
    await log.logCard(UUID_A, 'review')
    assert.deepEqual(await words(), [])
  })

  it('is empty when nothing was learned for the first time', async () => {
    const { words } = memoryLog([
      entry({ id: 'a', label: 'review' }),
      entry({ id: 'b', log_date: '2026-12-18' }),
    ])
    assert.deepEqual(await words(), [])
  })

  it('starts over at Helsinki midnight', async () => {
    const { log, words, setNow } = memoryLog()
    setNow('2026-12-19T21:59:00Z')
    await log.logCard(UUID_A, 'new')
    assert.deepEqual(await words(), ['word-1'])
    setNow('2026-12-19T22:00:00Z')
    assert.equal(log.today(), '2026-12-20')
    assert.deepEqual(await words(), [])
    await log.logCard(UUID_B, 'new')
    assert.deepEqual(await words(), ['word-2'])
  })

  it('never includes another user\'s new words', async () => {
    const { words } = memoryLog([
      entry({ id: 'mine', finnish_word: 'talo' }),
      entry({ id: 'theirs', user_id: UUID_B, finnish_word: 'muu', translation: 'other' }),
    ])
    assert.deepEqual(await words(), ['talo'])
  })
})
