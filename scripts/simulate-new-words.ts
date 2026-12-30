/*
 * Compares the old and new rules for adding words, on one deck.
 * Run: npx tsx scripts/simulate-new-words.ts
 *
 * The new rule and the scheduler are the app's own code; only the old rule lives here.
 */
import {
  appNewWordRule,
  simulateDeck,
  type NewWordRule,
  type SimResult,
} from '../src/lib/deckSimulation.ts'
import { DECK_SESSION_LIMIT } from '../src/lib/sessionLimits.ts'
import { GRADUATED_INTERVAL_DAYS } from '../src/lib/wordLevels.ts'

const DECK_WORDS = 200
const REPORT_DAYS = 90
const HORIZON_DAYS = 1095
const SEEDS = 40

/** Old rule: fill the pool while fewer than pool-size words have interval_days < 30. */
const oldRule: NewWordRule = (cards, _day, poolSize) =>
  Math.max(0, poolSize - cards.filter((card) => card.intervalDays < 30).length)

/** mulberry32: a small seeded generator, so every run prints the same numbers. */
function random(seed: number): () => number {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Right first time with probability `recall`; the rest split evenly between good and forgot. */
function answers(recall: number, seed: number): () => number {
  const next = random(seed)
  return () => {
    const r = next()
    if (r < recall) return 0
    return r < recall + (1 - recall) / 2 ? 1 : 2
  }
}

function mean(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

/** Median of the days a milestone was reached; 1-based day number for the table. */
function milestone(values: (number | null)[]): string {
  const sorted = values.map((v) => v ?? Number.POSITIVE_INFINITY).sort((a, b) => a - b)
  const median = sorted[Math.floor(sorted.length / 2)]
  return Number.isFinite(median) ? String(median + 1) : `>${HORIZON_DAYS}`
}

function run(rule: NewWordRule, poolSize: number, recall: number, sessions: number) {
  const results: SimResult[] = []
  for (let seed = 1; seed <= SEEDS; seed++) {
    results.push(
      simulateDeck({
        cards: [],
        notStarted: DECK_WORDS,
        poolSize,
        horizonDays: HORIZON_DAYS,
        sessionsOnDay: () => sessions,
        sessionLimit: DECK_SESSION_LIMIT,
        wrongCount: answers(recall, seed),
        newWordRule: rule,
      }),
    )
  }
  const window = results.map((result) => result.days.slice(0, REPORT_DAYS))
  return {
    allStarted: milestone(results.map((result) => result.allStartedDay)),
    allReached: milestone(results.map((result) => result.allReachedDay)),
    allGraduated: milestone(results.map((result) => result.allGraduatedDay)),
    meanReviews: mean(window.map((days) => mean(days.map((d) => d.reviewed)))).toFixed(1),
    meanMax: mean(window.map((days) => Math.max(...days.map((d) => d.reviewed)))).toFixed(1),
    worstMax: Math.max(...window.flatMap((days) => days.map((d) => d.reviewed))),
    worstMaxAllTime: Math.max(...results.flatMap((r) => r.days.map((d) => d.reviewed))),
    startedBy90: mean(window.map((days) => days.reduce((sum, d) => sum + d.added, 0))).toFixed(0),
  }
}

console.log(
  `Deck of ${DECK_WORDS} words, ${DECK_SESSION_LIMIT} words per session, one study day per day, ` +
    `${SEEDS} seeds. Milestones are the median day number; review counts cover days 1-${REPORT_DAYS}. ` +
    `"Learned" means an interval of ${GRADUATED_INTERVAL_DAYS} days or more.\n`,
)
console.log(
  '| Rule | Pool | Right first time | Sessions a day | Started by day 90 | All started (day) | Every word learned once (day) | All learned at once (day) | Words a day, mean | Words a day, max (typical) | Words a day, max (worst) | Max over whole run |',
)
console.log('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |')
for (const poolSize of [20, 30]) {
  for (const recall of [0.9, 0.8, 0.7]) {
    for (const sessions of [Number.POSITIVE_INFINITY, 1]) {
      for (const [name, rule] of [
        ['old', oldRule],
        ['new', appNewWordRule],
      ] as const) {
        const r = run(rule, poolSize, recall, sessions)
        console.log(
          `| ${name} | ${poolSize} | ${recall * 100}% | ${Number.isFinite(sessions) ? sessions : 'until none due'} | ${r.startedBy90} | ${r.allStarted} | ${r.allReached} | ${r.allGraduated} | ${r.meanReviews} | ${r.meanMax} | ${r.worstMax} | ${r.worstMaxAllTime} |`,
        )
      }
    }
  }
}
