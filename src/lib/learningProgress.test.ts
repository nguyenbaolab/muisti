import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { StudyLogDay } from '../types/database.ts'
import { addIsoDays, helsinkiIsoDate, isoDayDiff, mondayOf } from './helsinkiDate.ts'
import {
  deckProgress,
  percentLabel,
  recentPace,
  studiedDecks,
  summarizeTotals,
  weeklyCounts,
  type DeckInput,
  type DeckLogEntry,
  type ProgressInput,
} from './learningProgress.ts'

const today = '2026-12-30'
const ago = (days: number) => addIsoDays(today, -days)

function day(date: string, newCount: number, reviewCount: number): StudyLogDay {
  return {
    date,
    word_count: newCount + reviewCount,
    new_count: newCount,
    review_count: reviewCount,
  }
}

/** `perDay` log entries (the first `newPerDay` of them new) on each of the given days ago. */
function entries(daysAgo: number[], perDay = 10, newPerDay = 3): DeckLogEntry[] {
  return daysAgo.flatMap((n) =>
    Array.from({ length: perDay }, (_, i) => ({
      deck_id: 'd',
      log_date: ago(n),
      label: i < newPerDay ? ('new' as const) : ('review' as const),
    })),
  )
}

const fortnight = Array.from({ length: 14 }, (_, i) => i + 1)

function progress(count: number, intervalDays: number, dueIn = 2): ProgressInput[] {
  return Array.from({ length: count }, () => ({
    deckId: 'd',
    ease_factor: 2.5,
    interval_days: intervalDays,
    due_date: addIsoDays(today, dueIn),
    review_count: 3,
    last_reviewed_at: `${ago(3)}T10:00:00Z`,
  }))
}

const deck: DeckInput = { id: 'd', name: 'Ruoka', poolSize: 20, newPerDay: 7, totalWords: 100 }

describe('calendar helpers', () => {
  it('counts days across months, years and a DST change', () => {
    assert.equal(addIsoDays('2026-12-31', 1), '2027-01-01')
    assert.equal(addIsoDays('2026-03-01', -1), '2026-02-28')
    assert.equal(isoDayDiff('2026-03-28', '2026-03-30'), 2)
    assert.equal(isoDayDiff(today, ago(7)), -7)
  })

  it('starts weeks on Monday', () => {
    assert.equal(mondayOf('2026-12-28'), '2026-12-28')
    assert.equal(mondayOf('2027-01-03'), '2026-12-28')
    assert.equal(mondayOf('2027-01-04'), '2027-01-04')
  })

  it('moves "today" at Helsinki midnight, not UTC midnight', () => {
    assert.equal(helsinkiIsoDate(new Date('2026-12-30T21:59:59Z')), '2026-12-30')
    assert.equal(helsinkiIsoDate(new Date('2026-12-30T22:00:00Z')), '2026-12-31')
  })
})

describe('summarizeTotals', () => {
  it('splits the last 7 days (today included) from the 7 before them', () => {
    const totals = summarizeTotals(
      [day(today, 1, 10), day(ago(6), 2, 20), day(ago(7), 4, 40), day(ago(13), 8, 80), day(ago(14), 16, 160)],
      today,
    )
    assert.deepEqual(totals.last7, { newWords: 3, reviews: 30 })
    assert.deepEqual(totals.previous7, { newWords: 12, reviews: 120 })
  })

  it('gives no previous week when the log is younger than 14 days', () => {
    assert.equal(summarizeTotals([day(ago(12), 1, 1)], today).previous7, null)
    assert.notEqual(summarizeTotals([day(ago(13), 1, 1)], today).previous7, null)
  })

  it('counts studied days in the last 30 and says how many days the log covers', () => {
    const totals = summarizeTotals([day(today, 1, 0), day(ago(5), 0, 3), day(ago(11), 1, 1)], today)
    assert.equal(totals.studiedDays30, 3)
    assert.equal(totals.coveredDays30, 12)
    const old = summarizeTotals([day(ago(29), 1, 0), day(ago(30), 1, 0)], today)
    assert.equal(old.studiedDays30, 1)
    assert.equal(old.coveredDays30, 30)
  })

  it('handles an empty log', () => {
    assert.deepEqual(summarizeTotals([], today), {
      logStart: null,
      last7: { newWords: 0, reviews: 0 },
      previous7: null,
      studiedDays30: 0,
      coveredDays30: 0,
    })
    assert.deepEqual(weeklyCounts([], today), [])
  })
})

describe('weeklyCounts', () => {
  it('starts at the week the log began and marks partial weeks', () => {
    // 2026-12-19 is a Saturday, 2026-12-30 a Wednesday.
    const weeks = weeklyCounts([day('2026-12-19', 5, 0), day('2026-12-30', 1, 9)], today)
    assert.deepEqual(weeks, [
      { weekStart: '2026-12-14', partial: true, newWords: 5, reviews: 0 },
      { weekStart: '2026-12-21', partial: false, newWords: 0, reviews: 0 },
      { weekStart: '2026-12-28', partial: true, newWords: 1, reviews: 9 },
    ])
  })

  it('shows at most 8 weeks', () => {
    assert.equal(weeklyCounts([day(ago(200), 1, 1)], today).length, 8)
  })
})

describe('forecast', () => {
  it('needs 7 whole days of data for the deck', () => {
    assert.equal(recentPace(entries([1, 2, 6]), today), 'not-enough-data')
    assert.equal(recentPace([], today), 'not-enough-data')
    assert.notEqual(typeof recentPace(entries([7]), today), 'string')

    const short = deckProgress(deck, progress(20, 4), entries([1, 2, 3, 4, 5, 6]), today)
    assert.deepEqual(short.allStarted, { kind: 'unknown', reason: 'not-enough-data' })
    assert.deepEqual(short.allRemembered, { kind: 'unknown', reason: 'not-enough-data' })
    assert.deepEqual(short.allGraduated, { kind: 'unknown', reason: 'not-enough-data' })
  })

  it('measures pace over whole days of the last 14, leaving today out', () => {
    assert.deepEqual(recentPace(entries([0, 2, 4, 6, 8, 20], 25, 3), today), {
      // Window is days 14..1 ago; entries 2, 4, 6 and 8 days ago fall in it.
      studyDayShare: 4 / 14,
      sessionsPerStudyDay: 2,
      newWords: 12,
    })
    assert.equal(recentPace(entries([20]), today), 'no-recent-study')
  })

  it('says a long-paused deck was not studied lately, not that data is missing', () => {
    const rows = progress(20, 4).map((row) => ({ ...row, last_reviewed_at: `${ago(40)}T10:00:00Z` }))
    const result = deckProgress(deck, rows, [], today)
    assert.deepEqual(result.allStarted, { kind: 'unknown', reason: 'no-recent-study' })

    // Reviewed lately but with no log entry: there is simply not enough data.
    const recent = deckProgress(deck, progress(20, 4), [], today)
    assert.deepEqual(recent.allStarted, { kind: 'unknown', reason: 'not-enough-data' })
  })

  it('gives no date when nothing new was started lately', () => {
    const result = deckProgress(deck, progress(20, 4), entries(fortnight, 10, 0), today)
    assert.deepEqual(result.allStarted, { kind: 'unknown', reason: 'no-recent-new-words' })
    assert.deepEqual(result.allGraduated, { kind: 'unknown', reason: 'no-recent-new-words' })
  })

  it('dates the last new word, then all remembered, then all graduated', () => {
    const result = deckProgress(deck, progress(20, 4), entries(fortnight), today)
    const { allStarted, allRemembered, allGraduated } = result
    if (allStarted.kind !== 'date' || allRemembered.kind !== 'date' || allGraduated.kind !== 'date') {
      assert.fail('all three should have a date')
    }
    assert.ok(allStarted.date > today)
    assert.ok(allRemembered.date > allStarted.date)
    assert.ok(allGraduated.date > allRemembered.date)
    // 80 new words at 7 a day need at least 12 study days.
    assert.ok(isoDayDiff(today, allStarted.date) >= 11)
  })

  it('is later when the learner studies less often', () => {
    const daily = deckProgress(deck, progress(20, 4), entries(fortnight), today)
    const weekly = deckProgress(deck, progress(20, 4), entries([7, 14]), today)
    if (daily.allStarted.kind !== 'date' || weekly.allStarted.kind !== 'date') {
      assert.fail('both should have a date')
    }
    assert.ok(weekly.allStarted.date > daily.allStarted.date)
  })

  it('dates the last new word sooner with more new words a day, later with fewer', () => {
    const lastStart = (newPerDay: number) => {
      const { allStarted } = deckProgress(
        { ...deck, poolSize: 30, newPerDay },
        progress(20, 8),
        entries(fortnight),
        today,
      )
      if (allStarted.kind !== 'date') assert.fail('should have a date')
      return isoDayDiff(today, allStarted.date)
    }
    // 80 words left: at least 80 / number study days.
    assert.ok(lastStart(1) >= 79)
    assert.ok(lastStart(3) < lastStart(1))
    assert.ok(lastStart(7) < lastStart(3))
    assert.ok(lastStart(20) < lastStart(7))
  })

  it('says beyond the horizon when the pace is far too low', () => {
    const huge = { ...deck, totalWords: 500, poolSize: 10 }
    const result = deckProgress(huge, progress(10, 2), entries([14], 1, 1), today)
    assert.deepEqual(result.allStarted, { kind: 'beyond' })
  })

  it('reports finished decks as done without needing any log', () => {
    const result = deckProgress({ ...deck, totalWords: 5 }, progress(5, 21), [], today)
    assert.deepEqual(result.allStarted, { kind: 'done' })
    assert.deepEqual(result.allRemembered, { kind: 'done' })
    assert.deepEqual(result.allGraduated, { kind: 'done' })
  })

  it('marks each level done on its own', () => {
    const at20 = deckProgress({ ...deck, totalWords: 5 }, progress(5, 20), [], today)
    assert.deepEqual(at20.allRemembered, { kind: 'done' })
    assert.deepEqual(at20.allGraduated, { kind: 'unknown', reason: 'not-enough-data' })

    const at6 = deckProgress({ ...deck, totalWords: 5 }, progress(5, 6), [], today)
    assert.deepEqual(at6.allStarted, { kind: 'done' })
    assert.deepEqual(at6.allRemembered, { kind: 'unknown', reason: 'not-enough-data' })
  })
})

describe('deck numbers', () => {
  it('counts three nested levels at their boundaries, and what is left', () => {
    const rows = [...progress(1, 6), ...progress(2, 7), ...progress(4, 20), ...progress(8, 21)]
    const result = deckProgress(deck, rows, [], today)
    assert.equal(result.started, 15)
    assert.equal(result.remembered, 14)
    assert.equal(result.graduated, 8)
    assert.equal(result.notStarted, 85)
    assert.equal(result.notRemembered, 86)
    assert.equal(result.notGraduated, 92)
  })

  it('drops a forgotten word back to learned', () => {
    // The scheduler resets a forgotten word to 1 day.
    const result = deckProgress(deck, [...progress(9, 30), ...progress(1, 1)], [], today)
    assert.equal(result.started, 10)
    assert.equal(result.remembered, 9)
    assert.equal(result.graduated, 9)
  })

  it('lists only decks with progress', () => {
    const list = studiedDecks(
      [{ ...deck, id: 'other' }, deck],
      progress(3, 4),
      [],
      today,
    )
    assert.deepEqual(
      list.map((d) => d.id),
      ['d'],
    )
  })

  it('never shows 100% with a word left, or 0% with a word done', () => {
    assert.equal(percentLabel(499, 500), '99%')
    assert.equal(percentLabel(500, 500), '100%')
    assert.equal(percentLabel(1, 500), '<1%')
    assert.equal(percentLabel(0, 0), '0%')
  })
})
