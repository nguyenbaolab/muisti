import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { simulateDeck, type SimCard } from './deckSimulation.ts'

function card(intervalDays: number, dueDay: number): SimCard {
  return { easeFactor: 2.5, intervalDays, reviewCount: 3, dueDay, lastReviewDay: null }
}

function play(cards: SimCard[], wrongCount = () => 0) {
  return simulateDeck({
    cards,
    notStarted: 0,
    poolSize: 20,
    horizonDays: 100,
    sessionsOnDay: () => 1,
    sessionLimit: 20,
    wrongCount,
  })
}

describe('simulateDeck milestones', () => {
  it('counts a word as remembered from 7 days and graduated from 21', () => {
    assert.equal(play([card(7, 50)]).allRememberedDay, 0)
    assert.equal(play([card(6, 3)]).allRememberedDay, 3)
    assert.equal(play([card(21, 50)]).allReachedDay, 0)
    const twenty = play([card(20, 5)])
    assert.equal(twenty.allRememberedDay, 0)
    assert.equal(twenty.allReachedDay, 5)
    assert.equal(twenty.allGraduatedDay, 5)
  })

  it('remembers that a word was once remembered after it is forgotten', () => {
    // The first word is forgotten on day 0, while the second only gets there on day 2.
    const answers = [2, 0, 0, 0, 0, 0, 0, 0, 0, 0]
    let next = 0
    const result = play([card(10, 0), card(5, 2)], () => answers[next++] ?? 0)
    assert.equal(result.allRememberedDay, 2)
  })
})
