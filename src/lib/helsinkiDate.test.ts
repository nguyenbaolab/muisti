import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { helsinkiIsoDate, isIsoDate } from './helsinkiDate.ts'

const at = (iso: string) => helsinkiIsoDate(new Date(iso))

describe('helsinkiIsoDate', () => {
  it('uses the Helsinki day, not the UTC day', () => {
    // Winter (EET, UTC+2): 22:30Z on New Year's Eve is already 00:30 on Jan 1 in Helsinki.
    assert.equal(at('2026-12-31T22:30:00Z'), '2027-01-01')
    assert.equal(at('2026-12-31T21:59:59Z'), '2026-12-31')
    // Summer (EEST, UTC+3): 21:30Z is already the next day.
    assert.equal(at('2026-07-10T21:30:00Z'), '2026-07-11')
    assert.equal(at('2026-07-10T20:59:59Z'), '2026-07-10')
  })

  it('rolls over at Helsinki midnight (winter)', () => {
    assert.equal(at('2026-01-14T21:59:59.999Z'), '2026-01-14')
    assert.equal(at('2026-01-14T22:00:00.000Z'), '2026-01-15')
  })

  it('rolls over at Helsinki midnight (summer)', () => {
    assert.equal(at('2026-06-14T20:59:59.999Z'), '2026-06-14')
    assert.equal(at('2026-06-14T21:00:00.000Z'), '2026-06-15')
  })

  it('handles the spring DST change (2026-03-29, EET -> EEST at 03:00)', () => {
    // Midnight before the change is still UTC+2.
    assert.equal(at('2026-03-28T21:59:59Z'), '2026-03-28')
    assert.equal(at('2026-03-28T22:00:00Z'), '2026-03-29')
    // The clock jumps 03:00 -> 04:00 (01:00Z); the day stays the 29th throughout.
    assert.equal(at('2026-03-29T00:59:59Z'), '2026-03-29')
    assert.equal(at('2026-03-29T01:00:00Z'), '2026-03-29')
    // The 29th is only 23 hours long: its midnight end is 21:00Z (UTC+3), not 22:00Z.
    assert.equal(at('2026-03-29T20:59:59Z'), '2026-03-29')
    assert.equal(at('2026-03-29T21:00:00Z'), '2026-03-30')
  })

  it('handles the autumn DST change (2026-10-25, EEST -> EET at 04:00)', () => {
    // Midnight before the change is still UTC+3.
    assert.equal(at('2026-10-24T20:59:59Z'), '2026-10-24')
    assert.equal(at('2026-10-24T21:00:00Z'), '2026-10-25')
    // The clock repeats 03:00-04:00 (00:00Z-02:00Z); the day stays the 25th throughout.
    assert.equal(at('2026-10-25T00:59:59Z'), '2026-10-25')
    assert.equal(at('2026-10-25T01:00:00Z'), '2026-10-25')
    // The 25th is 25 hours long: its midnight end is 22:00Z (UTC+2), not 21:00Z.
    assert.equal(at('2026-10-25T21:59:59Z'), '2026-10-25')
    assert.equal(at('2026-10-25T22:00:00Z'), '2026-10-26')
  })

  it('accepts epoch milliseconds and defaults to now', () => {
    assert.equal(helsinkiIsoDate(Date.parse('2026-12-31T22:30:00Z')), '2027-01-01')
    assert.match(helsinkiIsoDate(), /^\d{4}-\d{2}-\d{2}$/)
  })
})

describe('isIsoDate', () => {
  it('accepts real dates only', () => {
    assert.equal(isIsoDate('2026-12-19'), true)
    assert.equal(isIsoDate('2028-02-29'), true)
    assert.equal(isIsoDate('2027-02-29'), false)
    assert.equal(isIsoDate('2026-13-01'), false)
    assert.equal(isIsoDate('2026-2-3'), false)
    assert.equal(isIsoDate('2026-12-19T00:00:00Z'), false)
    assert.equal(isIsoDate(''), false)
  })
})
