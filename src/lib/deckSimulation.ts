import { computeNextReview } from './srs'
import {
  NEW_WORD_SLOT_INTERVAL_DAYS,
  NEW_WORDS_PER_DAY_DEFAULT,
  planNewWords,
} from './newWords'
import { isGraduated, isRemembered } from './wordLevels'

/*
 * Plays one deck forward day by day: add new words, review due words in sessions, reschedule
 * with the app's own scheduler. Days are numbers, 0 being the first simulated day.
 */

export type SimCard = {
  easeFactor: number
  intervalDays: number
  reviewCount: number
  dueDay: number
  /** Day of the most recent review, null if not reviewed during the simulation or before it. */
  lastReviewDay: number | null
  /** Set once the word has been «Đã nhớ». */
  reachedRemembered?: boolean
  /** Set once the word has been «Đã thuộc». */
  reached?: boolean
}

export type NewWordRule = (
  cards: SimCard[],
  day: number,
  poolSize: number,
  perDay: number,
) => number

/** The app's rule (newWords.ts), applied to simulated cards. */
export const appNewWordRule: NewWordRule = (cards, day, poolSize, perDay) =>
  planNewWords({
    poolSize,
    perDay,
    startedCount: cards.length,
    slotCount: cards.filter((card) => card.intervalDays < NEW_WORD_SLOT_INTERVAL_DAYS).length,
    dueCount: cards.filter((card) => card.dueDay <= day).length,
    newToday: cards.filter((card) =>
      card.reviewCount === 0
        ? card.dueDay >= day
        : card.reviewCount === 1 && card.lastReviewDay === day,
    ).length,
  })

export type SimDay = { day: number; added: number; reviewed: number; dueLeft: number }

export type SimResult = {
  days: SimDay[]
  /** First day with every word of the deck started, null if not within the horizon. */
  allStartedDay: number | null
  /** First day with every word started and «Đã thuộc» at the same moment, or null. */
  allGraduatedDay: number | null
  /** First day by which every word has been «Đã nhớ» at least once, or null. */
  allRememberedDay: number | null
  /**
   * First day by which every word has been «Đã thuộc» at least once. A large deck rarely has
   * all words there at the same moment, because some are always being relearned.
   */
  allReachedDay: number | null
}

export type SimOptions = {
  cards: SimCard[]
  notStarted: number
  poolSize: number
  /** Daily cap on new words; the app's default when not given. */
  perDay?: number
  horizonDays: number
  /** 0 = no study that day. Infinity = keep going until nothing is due. */
  sessionsOnDay: (day: number) => number
  sessionLimit: number
  /** Wrong answers before the word is answered correctly (0 = easy, 1 = good, 2+ = forgot). */
  wrongCount: () => number
  newWordRule?: NewWordRule
  /** Stop as soon as every word has been graduated once. */
  stopWhenAllReached?: boolean
}

export function simulateDeck(options: SimOptions): SimResult {
  const rule = options.newWordRule ?? appNewWordRule
  const cards = options.cards.map((card) => ({
    ...card,
    reachedRemembered: card.reachedRemembered || isRemembered(card.intervalDays),
    reached: card.reached || isGraduated(card.intervalDays),
  }))
  let notStarted = options.notStarted
  const days: SimDay[] = []
  let allStartedDay: number | null = null
  let allGraduatedDay: number | null = null
  let allRememberedDay: number | null = null
  let allReachedDay: number | null = null

  for (let day = 0; day < options.horizonDays; day++) {
    let added = 0
    let reviewed = 0
    const sessions = options.sessionsOnDay(day)

    for (let session = 0; session < sessions; session++) {
      const perDay = options.perDay ?? NEW_WORDS_PER_DAY_DEFAULT
      const fresh = Math.min(notStarted, rule(cards, day, options.poolSize, perDay))
      for (let i = 0; i < fresh; i++) {
        cards.push({
          easeFactor: 2.5,
          intervalDays: 0,
          reviewCount: 0,
          dueDay: day,
          lastReviewDay: null,
          reachedRemembered: false,
          reached: false,
        })
      }
      notStarted -= fresh
      added += fresh

      const due = cards
        .filter((card) => card.dueDay <= day)
        .sort((a, b) => a.dueDay - b.dueDay)
        .slice(0, options.sessionLimit)
      if (due.length === 0) break

      for (const card of due) {
        const next = computeNextReview({
          easeFactor: card.easeFactor,
          intervalDays: card.intervalDays,
          reviewCount: card.reviewCount,
          wrongCount: options.wrongCount(),
        })
        card.easeFactor = next.easeFactor
        card.intervalDays = next.intervalDays
        card.dueDay = day + next.intervalDays
        card.reviewCount += 1
        card.lastReviewDay = day
        if (isRemembered(next.intervalDays)) card.reachedRemembered = true
        if (isGraduated(next.intervalDays)) card.reached = true
      }
      reviewed += due.length
    }

    days.push({ day, added, reviewed, dueLeft: cards.filter((card) => card.dueDay <= day).length })

    if (allStartedDay === null && notStarted === 0) allStartedDay = day
    if (
      allGraduatedDay === null &&
      notStarted === 0 &&
      cards.every((card) => isGraduated(card.intervalDays))
    ) {
      allGraduatedDay = day
    }
    if (
      allRememberedDay === null &&
      notStarted === 0 &&
      cards.every((card) => card.reachedRemembered)
    ) {
      allRememberedDay = day
    }
    if (allReachedDay === null && notStarted === 0 && cards.every((card) => card.reached)) {
      allReachedDay = day
      if (options.stopWhenAllReached) break
    }
  }

  return { days, allStartedDay, allRememberedDay, allGraduatedDay, allReachedDay }
}
