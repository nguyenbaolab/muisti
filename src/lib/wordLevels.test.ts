import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { computeNextReview } from './srs.ts'
import {
  GRADUATED_INTERVAL_DAYS,
  isDeckGraduated,
  isGraduated,
  isRemembered,
  REMEMBERED_INTERVAL_DAYS,
} from './wordLevels.ts'

/** The word after each of these answers in turn (0 = right first time, 2 = forgot). */
function answer(wrongCounts: number[]) {
  let word = { easeFactor: 2.5, intervalDays: 0, reviewCount: 0 }
  return wrongCounts.map((wrongCount) => {
    const next = computeNextReview({ ...word, wrongCount })
    word = { ...next, reviewCount: word.reviewCount + 1 }
    return word.intervalDays
  })
}

describe('word levels', () => {
  it('uses 7 days for remembered and 21 for graduated', () => {
    assert.equal(REMEMBERED_INTERVAL_DAYS, 7)
    assert.equal(GRADUATED_INTERVAL_DAYS, 21)
    assert.deepEqual([0, 6, 7, 20, 21, 180].map(isRemembered), [false, false, true, true, true, true])
    assert.deepEqual([0, 6, 7, 20, 21, 180].map(isGraduated), [false, false, false, false, true, true])
  })

  // The example and the "why does a word drop" text in WordLevelsHelp.
  it('goes up over 4, 11 and 31 days and drops back to learned when forgotten', () => {
    const intervals = answer([0, 0, 0, 2])
    assert.deepEqual(intervals, [4, 11, 31, 1])
    assert.deepEqual(intervals.map(isRemembered), [false, true, true, false])
    assert.deepEqual(intervals.map(isGraduated), [false, false, true, false])
  })

  it('does not drop a level on one wrong answer', () => {
    const [, , graduated, after] = answer([0, 0, 0, 1])
    assert.ok(after > graduated)
  })
})

describe('isDeckGraduated', () => {
  it('needs every word started and at 21 days or more', () => {
    assert.equal(isDeckGraduated(3, [21, 25, 180]), true)
    assert.equal(isDeckGraduated(3, [20, 25, 180]), false)
    assert.equal(isDeckGraduated(3, [21, 25]), false)
    assert.equal(isDeckGraduated(0, []), false)
  })
})
