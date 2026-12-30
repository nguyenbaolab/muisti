import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  isNewToday,
  MAX_NEW_WORDS_PER_DAY,
  NEW_WORD_DUE_BACKLOG_LIMIT,
  NEW_WORD_SLOT_INTERVAL_DAYS,
  newWordDays,
  newWordsToAdd,
  planNewWords,
  type NewWordProgressRow,
} from './newWords.ts'
import { helsinkiDayStart, helsinkiIsoDate } from './helsinkiDate.ts'

const days = { helsinkiToday: '2026-12-30', dayStartLocalDate: '2026-12-30' }
const now = new Date('2026-12-30T10:00:00Z')
const today = '2026-12-30'

let nextId = 0

/** A word studied a few times, not due, not new today. */
function row(overrides: Partial<NewWordProgressRow> = {}): NewWordProgressRow {
  return {
    vocab_item_id: `w${nextId++}`,
    interval_days: 11,
    due_date: '2027-01-10',
    review_count: 3,
    last_reviewed_at: '2026-12-20T10:00:00Z',
    ...overrides,
  }
}

function rows(count: number, overrides: Partial<NewWordProgressRow> = {}): NewWordProgressRow[] {
  return Array.from({ length: count }, () => row(overrides))
}

function add(progress: NewWordProgressRow[], poolSize = 20, loggedNewIds?: string[]): number {
  return newWordsToAdd(progress, { poolSize, localToday: today, now, loggedNewIds })
}

describe('planNewWords', () => {
  it('uses the documented starting values', () => {
    assert.equal(NEW_WORD_SLOT_INTERVAL_DAYS, 7)
    assert.equal(MAX_NEW_WORDS_PER_DAY, 7)
    assert.equal(NEW_WORD_DUE_BACKLOG_LIMIT, 20)
  })

  it('fills the whole pool with the first batch, beyond the daily cap', () => {
    assert.equal(add([], 30), 30)
    assert.equal(add([], 10), 10)
  })

  it('counts a word against the pool only while its interval is below 7 days', () => {
    assert.equal(add(rows(20, { interval_days: 6 })), 0)
    assert.equal(add([...rows(17, { interval_days: 6 }), ...rows(3, { interval_days: 7 })]), 3)
    // Under the old rule (interval below 30) these would all still hold a slot.
    assert.equal(add(rows(20, { interval_days: 29 })), MAX_NEW_WORDS_PER_DAY)
  })

  it('adds at most 7 words a day after the first batch', () => {
    assert.equal(add(rows(30), 30), 7)
    const newToday = {
      interval_days: 4,
      review_count: 1,
      last_reviewed_at: '2026-12-30T08:00:00Z',
    }
    assert.equal(add([...rows(30), ...rows(6, newToday)], 30), 1)
    assert.equal(add([...rows(30), ...rows(7, newToday)], 30), 0)
    assert.equal(add([...rows(30), ...rows(9, newToday)], 30), 0)
  })

  it('counts a word once whether the progress row, the study log or both show it', () => {
    const started = rows(30)
    const learnedNow = row({ review_count: 1, last_reviewed_at: '2026-12-30T08:00:00Z' })
    const logged = [learnedNow.vocab_item_id, started[0].vocab_item_id, started[1].vocab_item_id]
    assert.equal(add([...started, learnedNow], 30, logged), 4)
  })

  it('adds nothing while more than 20 words are due', () => {
    const due = { due_date: today }
    assert.equal(add(rows(20, due)), 7)
    assert.equal(add(rows(21, due)), 0)
    assert.equal(add(rows(21, { due_date: '2026-12-01' })), 0)
    assert.equal(add([...rows(20, due), ...rows(5, { due_date: '2026-12-31' })]), 7)
  })

  it('never returns a negative number when the pool was lowered', () => {
    assert.equal(
      planNewWords({ poolSize: 10, startedCount: 25, slotCount: 25, dueCount: 0, newToday: 0 }),
      0,
    )
  })
})

describe('isNewToday', () => {
  it('counts an unreviewed word enrolled today but not one left over from yesterday', () => {
    const unreviewed = { interval_days: 0, review_count: 0, last_reviewed_at: null }
    assert.equal(isNewToday(row({ ...unreviewed, due_date: '2026-12-30' }), days), true)
    assert.equal(isNewToday(row({ ...unreviewed, due_date: '2026-12-29' }), days), false)
  })

  it('takes the Helsinki day of the first review, on both sides of midnight', () => {
    // Helsinki is UTC+2 in winter: 22:00Z is midnight.
    const first = (at: string) => row({ review_count: 1, last_reviewed_at: at })
    assert.equal(isNewToday(first('2026-12-29T21:59:59Z'), days), false)
    assert.equal(isNewToday(first('2026-12-29T22:00:00Z'), days), true)
    assert.equal(isNewToday(first('2026-12-30T21:59:59Z'), days), true)
    assert.equal(isNewToday(first('2026-12-30T22:00:00Z'), days), false)
  })

  it('follows summer time (UTC+3)', () => {
    const summer = { helsinkiToday: '2026-07-10', dayStartLocalDate: '2026-07-10' }
    const first = (at: string) => row({ review_count: 1, last_reviewed_at: at })
    assert.equal(isNewToday(first('2026-07-09T20:59:59Z'), summer), false)
    assert.equal(isNewToday(first('2026-07-09T21:00:00Z'), summer), true)
  })

  it('does not count a word that has been reviewed twice', () => {
    assert.equal(
      isNewToday(row({ review_count: 2, last_reviewed_at: '2026-12-30T08:00:00Z' }), days),
      false,
    )
  })

  it('takes unreviewed words from the device date at the start of the Helsinki day', () => {
    const unreviewed = { review_count: 0, last_reviewed_at: null }
    // A device behind Helsinki was still on the 29th when the Helsinki 30th began.
    const behind = { helsinkiToday: '2026-12-30', dayStartLocalDate: '2026-12-29' }
    assert.equal(isNewToday(row({ ...unreviewed, due_date: '2026-12-29' }), behind), true)
    assert.equal(isNewToday(row({ ...unreviewed, due_date: '2026-12-28' }), behind), false)
  })
})

describe('newWordDays', () => {
  it('finds the start of the Helsinki day in winter and summer and on the DST days', () => {
    for (const instant of [
      '2027-01-10T13:00:00Z',
      '2027-07-10T13:00:00Z',
      '2027-03-28T13:00:00Z',
      '2027-10-31T13:00:00Z',
    ]) {
      const start = helsinkiDayStart(new Date(instant))
      assert.equal(helsinkiIsoDate(start), instant.slice(0, 10))
      assert.notEqual(helsinkiIsoDate(start.getTime() - 1), instant.slice(0, 10))
    }
    assert.equal(newWordDays(now).helsinkiToday, today)
  })
})
