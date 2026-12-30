import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { deckSessionRows } from './deckSession.ts'

const rows = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, i) => ({ id: `${prefix}${i}` }))
const ids = (list: { id: string }[]) => list.map((row) => row.id)

describe('deckSessionRows', () => {
  for (const newCount of [0, 1, 7, 20]) {
    it(`keeps ${newCount} places for new words and fills the rest oldest first`, () => {
      const result = deckSessionRows(rows('new', newCount), rows('old', 20), 20)
      assert.deepEqual(ids(result), [...ids(rows('new', newCount)), ...ids(rows('old', 20 - newCount))])
    })
  }

  it('never goes over the limit, even with more new words than places', () => {
    assert.deepEqual(ids(deckSessionRows(rows('new', 30), rows('old', 20), 20)), ids(rows('new', 20)))
  })

  it('takes a word listed in both only once', () => {
    // Few due words: the oldest-first list reaches into today's new ones.
    const oldest = [...rows('old', 3), ...rows('new', 2)]
    assert.deepEqual(ids(deckSessionRows(rows('new', 2), oldest, 20)), [
      'new0',
      'new1',
      'old0',
      'old1',
      'old2',
    ])
  })
})
