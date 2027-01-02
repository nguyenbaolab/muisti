import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  ACTIVE_POOL_SIZE_DEFAULT,
  ACTIVE_POOL_SIZE_MAX,
  ACTIVE_POOL_SIZE_MIN,
  activePoolSizeRangeMessage,
  isValidActivePoolSize,
  parseActivePoolSizeDraft,
} from './deckLimits.ts'
import { deckStartReviewPoolHint } from './deckLimits'

describe('active pool size limits', () => {
  it('matches the create-deck range 10 to 30 with default 20', () => {
    assert.equal(ACTIVE_POOL_SIZE_MIN, 10)
    assert.equal(ACTIVE_POOL_SIZE_MAX, 30)
    assert.equal(ACTIVE_POOL_SIZE_DEFAULT, 20)
  })

  it('accepts integers inside the inclusive range', () => {
    assert.equal(isValidActivePoolSize(10), true)
    assert.equal(isValidActivePoolSize(20), true)
    assert.equal(isValidActivePoolSize(30), true)
  })

  it('rejects values outside the range and non-integers', () => {
    assert.equal(isValidActivePoolSize(9), false)
    assert.equal(isValidActivePoolSize(31), false)
    assert.equal(isValidActivePoolSize(20.5), false)
    assert.equal(isValidActivePoolSize(Number.NaN), false)
  })

  it('parses draft strings and rejects empty or invalid input', () => {
    assert.equal(parseActivePoolSizeDraft('20'), 20)
    assert.equal(parseActivePoolSizeDraft(' 15 '), 15)
    assert.equal(parseActivePoolSizeDraft(''), null)
    assert.equal(parseActivePoolSizeDraft('2'), null)
    assert.equal(parseActivePoolSizeDraft('20.0'), null)
    assert.equal(parseActivePoolSizeDraft('abc'), null)
  })

  it('builds the range message from the shared constants', () => {
    assert.equal(
      activePoolSizeRangeMessage(),
      `Nhập số nguyên từ ${ACTIVE_POOL_SIZE_MIN} đến ${ACTIVE_POOL_SIZE_MAX}.`,
    )
  })

  it('keeps the start-review pool hint exact', () => {
    assert.equal(
      deckStartReviewPoolHint(),
      'Bắt đầu ôn tập sẽ ôn các từ đến hạn (tối đa 20 từ mỗi phiên) và thêm từ mới khi còn chỗ. Sau đợt đầu, mỗi ngày thêm tối đa bằng «Số từ mới mỗi ngày» của deck (mặc định 7).',
    )
  })
})
