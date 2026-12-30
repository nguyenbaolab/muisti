/*
 * The daily cap has to hold when two sessions start at once and on a device set to another
 * time zone. Runs enrollNewWords and the real scheduler against an in-memory database.
 */
import assert from 'node:assert/strict'
import { after, afterEach, beforeEach, describe, it, mock } from 'node:test'
import { enrollNewWords } from './enrollNewWords.ts'
import { helsinkiIsoDate } from './helsinkiDate.ts'
import { computeNextReview, todayLocalIsoDate } from './srs.ts'

type Client = Parameters<typeof enrollNewWords>[0]

type Progress = {
  vocab_item_id: string
  ease_factor: number
  interval_days: number
  due_date: string
  review_count: number
  last_reviewed_at: string | null
}

type LogRow = {
  user_id: string
  deck_id: string
  vocab_item_id: string
  log_date: string
  label: 'new' | 'review'
}

type FakeOptions = {
  poolSize: number
  learned: number
  words?: number
  /** What my_new_word_limits answers for today; no saved row when not given. */
  perDay?: number
}

function fakeDb(options: FakeOptions) {
  const words = Array.from({ length: options.words ?? 200 }, (_, i) => `word-${i}`)
  const progress = new Map<string, Progress>()
  for (const id of words.slice(0, options.learned)) {
    progress.set(id, {
      vocab_item_id: id,
      ease_factor: 2.5,
      interval_days: 40,
      due_date: '2028-01-01',
      review_count: 5,
      last_reviewed_at: '2026-12-01T10:00:00Z',
    })
  }
  const log: LogRow[] = []
  const state = {
    logError: false,
    perDay: options.perDay,
    limitError: null as { code: string; message: string } | null,
  }
  let listings = 0
  const tick = () => new Promise((resolve) => setImmediate(resolve))

  const client = {
    async rpc() {
      await tick()
      if (state.limitError) return { data: null, error: state.limitError }
      const rows =
        state.perDay === undefined
          ? []
          : [{ deck_id: 'd1', today_words: state.perDay, next_words: state.perDay }]
      return { data: rows, error: null }
    },
    from(table: string) {
      const filters: [string, unknown][] = []
      const builder = {
        select: () => builder,
        eq: (column: string, value: unknown) => {
          filters.push([column, value])
          return builder
        },
        single: async () => {
          await tick()
          return { data: { active_pool_size: options.poolSize }, error: null }
        },
        insert: async (rows: Progress[]) => {
          await tick()
          // One statement: a single duplicate rejects the whole batch.
          if (rows.some((row) => progress.has(row.vocab_item_id))) {
            return { error: { code: '23505' } }
          }
          for (const row of rows) {
            progress.set(row.vocab_item_id, { ...row, last_reviewed_at: null })
          }
          return { error: null }
        },
        then(resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) {
          let result: { data: unknown; error: unknown }
          if (table === 'user_vocab_progress') {
            result = { data: [...progress.values()].map((row) => ({ ...row })), error: null }
          } else if (table === 'vocab_items') {
            // Without ORDER BY the database may return rows in any order.
            const start = (listings++ * 37) % words.length
            const rotated = [...words.slice(start), ...words.slice(0, start)]
            result = { data: rotated.map((id) => ({ id })), error: null }
          } else if (state.logError) {
            result = { data: null, error: { message: 'log unavailable' } }
          } else {
            const rows = log.filter((row) =>
              filters.every(([column, value]) => row[column as keyof LogRow] === value),
            )
            result = { data: rows, error: null }
          }
          return tick()
            .then(() => result)
            .then(resolve, reject)
        },
      }
      return builder
    },
  } as unknown as Client

  const start = () =>
    enrollNewWords(client, { userId: 'u1', deckId: 'd1', todayIso: todayLocalIsoDate() })

  /** Review every due word, writing progress and the study log the way ReviewPage does. */
  function reviewDue(wrongCount: number) {
    const today = todayLocalIsoDate()
    const logDate = helsinkiIsoDate(new Date())
    for (const row of progress.values()) {
      if (row.due_date > today) continue
      const next = computeNextReview({
        easeFactor: row.ease_factor,
        intervalDays: row.interval_days,
        reviewCount: row.review_count,
        wrongCount,
      })
      // One entry per word per day; the first label wins.
      if (!log.some((e) => e.vocab_item_id === row.vocab_item_id && e.log_date === logDate)) {
        log.push({
          user_id: 'u1',
          deck_id: 'd1',
          vocab_item_id: row.vocab_item_id,
          log_date: logDate,
          label: row.review_count === 0 ? 'new' : 'review',
        })
      }
      row.ease_factor = next.easeFactor
      row.interval_days = next.intervalDays
      row.due_date = next.dueDate
      row.review_count += 1
      row.last_reviewed_at = new Date().toISOString()
    }
  }

  const added = () => progress.size - options.learned
  return { start, reviewDue, added, log, state, progress }
}

const clock = (iso: string) => mock.timers.setTime(Date.parse(iso))
const originalZone = process.env.TZ

beforeEach(() => mock.timers.enable({ apis: ['Date'], now: Date.parse('2027-01-10T10:00:00Z') }))
afterEach(() => mock.timers.reset())
after(() => {
  if (originalZone === undefined) delete process.env.TZ
  else process.env.TZ = originalZone
})

describe('sessions starting at the same moment', () => {
  beforeEach(() => {
    process.env.TZ = 'Europe/Helsinki'
  })

  it('add 7 words between them on a deck already in use', async () => {
    const db = fakeDb({ poolSize: 30, learned: 5 })
    const results = await Promise.all([db.start(), db.start(), db.start()])
    assert.equal(db.added(), 7)
    assert.deepEqual(
      results.map((r) => r.fatalError),
      [null, null, null],
    )
    assert.equal(
      results.reduce((sum, r) => sum + r.enrolledCount, 0),
      7,
    )
  })

  it('add one first batch between them on a new deck', async () => {
    const db = fakeDb({ poolSize: 30, learned: 0 })
    await Promise.all([db.start(), db.start()])
    assert.equal(db.added(), 30)
  })
})

describe("the learner's own daily number", () => {
  beforeEach(() => {
    process.env.TZ = 'Europe/Helsinki'
  })

  for (const perDay of [1, 3, 12, 20]) {
    it(`adds ${perDay} a day, also when tabs start at the same moment`, async () => {
      const db = fakeDb({ poolSize: 30, learned: 5, perDay })
      await Promise.all([db.start(), db.start()])
      assert.equal(db.added(), perDay)
      assert.deepEqual(await db.start(), { fatalError: null, enrolledCount: 0 })
    })
  }

  it('adds the difference after a raise and nothing after a cut takes force', async () => {
    const db = fakeDb({ poolSize: 30, learned: 5, perDay: 7 })
    await db.start()
    db.reviewDue(0)
    db.state.perDay = 10
    await db.start()
    assert.equal(db.added(), 10)
    db.state.perDay = 4
    assert.equal((await db.start()).enrolledCount, 0)
    assert.equal(db.added(), 10)
  })

  it('leaves the first batch of a new deck at the pool size', async () => {
    const db = fakeDb({ poolSize: 30, learned: 0, perDay: 1 })
    assert.deepEqual(await db.start(), { fatalError: null, enrolledCount: 30 })
  })

  it('says when the pool allows fewer words than the number', async () => {
    const db = fakeDb({ poolSize: 10, learned: 5, perDay: 20 })
    assert.deepEqual(await db.start(), {
      fatalError: null,
      enrolledCount: 10,
      block: { kind: 'pool', poolSize: 10, freeSlots: 10 },
    })
    db.state.perDay = 20
    assert.deepEqual((await db.start()).block, { kind: 'pool', poolSize: 10, freeSlots: 0 })
  })

  for (const perDay of [1, 7, 20]) {
    it(`adds nothing rather than guessing when ${perDay} cannot be read, then adds ${perDay}`, async () => {
      const quiet = console.error
      console.error = () => {}
      try {
        const db = fakeDb({ poolSize: 30, learned: 5, perDay })
        db.state.limitError = { code: '57014', message: 'timeout' }
        assert.deepEqual(await db.start(), {
          fatalError: null,
          enrolledCount: 0,
          limitUnread: true,
        })
        assert.equal(db.added(), 0)
        db.state.limitError = null
        assert.equal((await db.start()).enrolledCount, perDay)
      } finally {
        console.error = quiet
      }
    })
  }

  it('gives a new deck its first batch without reading the number', async () => {
    const db = fakeDb({ poolSize: 30, learned: 0 })
    db.state.limitError = { code: '57014', message: 'timeout' }
    assert.deepEqual(await db.start(), { fatalError: null, enrolledCount: 30 })
  })

  it('uses 7 while the migration has not been run', async () => {
    const db = fakeDb({ poolSize: 30, learned: 5 })
    db.state.limitError = { code: 'PGRST202', message: 'Could not find the function' }
    assert.deepEqual(await db.start(), { fatalError: null, enrolledCount: 7 })
  })
})

describe('the due backlog', () => {
  beforeEach(() => {
    process.env.TZ = 'Europe/Helsinki'
  })

  function withDue(count: number) {
    const db = fakeDb({ poolSize: 30, learned: count })
    for (const row of db.progress.values()) row.due_date = '2027-01-01'
    return db
  }

  it('still adds words at 30 due', async () => {
    assert.deepEqual(await withDue(30).start(), { fatalError: null, enrolledCount: 7 })
  })

  it('adds none at 31 due and says why', async () => {
    assert.deepEqual(await withDue(31).start(), {
      fatalError: null,
      enrolledCount: 0,
      block: { kind: 'backlog', dueCount: 31 },
    })
  })

  it('lets two tabs at 30 due add 7 between them', async () => {
    const db = withDue(30)
    await Promise.all([db.start(), db.start()])
    assert.equal(db.added(), 7)
  })
})

describe('a device outside Finland', () => {
  // Both instants are on 10 January in Helsinki; in New York the date changes between them.
  const newYorkEvening = '2027-01-10T04:00:00Z'
  const newYorkMorning = '2027-01-10T13:00:00Z'

  it('does not add more after forgotten words come back the same Helsinki day', async () => {
    process.env.TZ = 'America/New_York'
    const db = fakeDb({ poolSize: 30, learned: 5 })
    clock(newYorkEvening)
    await db.start()
    db.reviewDue(2)
    clock(newYorkMorning)
    await db.start()
    db.reviewDue(0)
    await db.start()
    assert.equal(db.added(), 7)
  })

  it('does not add more while words enrolled that Helsinki day are still unreviewed', async () => {
    process.env.TZ = 'America/New_York'
    const db = fakeDb({ poolSize: 30, learned: 5 })
    clock(newYorkEvening)
    await db.start()
    clock(newYorkMorning)
    await db.start()
    assert.equal(db.added(), 7)

    // The next Helsinki day has its own allowance.
    clock('2027-01-11T13:00:00Z')
    await db.start()
    assert.equal(db.added(), 14)
  })

  it('holds for a device ahead of Helsinki too', async () => {
    process.env.TZ = 'Asia/Ho_Chi_Minh'
    const db = fakeDb({ poolSize: 30, learned: 5 })
    // 23:00 in Vietnam on 10 January, then 00:30 on the 11th: one Helsinki day.
    clock('2027-01-10T16:00:00Z')
    await db.start()
    db.reviewDue(2)
    clock('2027-01-10T17:30:00Z')
    await db.start()
    db.reviewDue(0)
    await db.start()
    assert.equal(db.added(), 7)
  })
})

describe('when the study log cannot be read', () => {
  it('still adds words, counted from progress alone', async () => {
    process.env.TZ = 'Europe/Helsinki'
    const quiet = console.error
    console.error = () => {}
    try {
      const db = fakeDb({ poolSize: 30, learned: 5 })
      db.state.logError = true
      assert.deepEqual(await db.start(), { fatalError: null, enrolledCount: 7 })
      db.reviewDue(0)
      assert.deepEqual(await db.start(), { fatalError: null, enrolledCount: 0 })
    } finally {
      console.error = quiet
    }
  })
})
