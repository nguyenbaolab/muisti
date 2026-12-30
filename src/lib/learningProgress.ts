import type { StudyLogDay, StudyLogLabel } from '../types/database'
import { simulateDeck, type SimCard } from './deckSimulation'
import { addIsoDays, helsinkiIsoDate, isoDayDiff, mondayOf } from './helsinkiDate'
import { DECK_SESSION_LIMIT } from './sessionLimits'
import { isGraduated, isRemembered } from './wordLevels'

/*
 * Numbers for the "Tiến độ học" block on the home page. Everything comes from the signed-in
 * user's progress rows and study log. Dates are Europe/Helsinki calendar days.
 *
 * The study log holds one entry per word per day and only for scheduled reviews, so a "review"
 * here is a word reviewed on a day, not an answer. There is no history of intervals, study
 * time or answer accuracy, so nothing about those is shown.
 */

/** A forecast needs at least this many whole days between a deck's first entry and today. */
export const FORECAST_MIN_DATA_DAYS = 7
/** The recent pace is measured over at most this many days before today. */
export const FORECAST_WINDOW_DAYS = 14
/** How far back deck entries are read: enough to tell a pause from a new start. */
export const FORECAST_LOG_DAYS = 28
export const FORECAST_HORIZON_DAYS = 3 * 365
/** Assumed share of future reviews answered correctly first time; the log has no grades. */
export const FORECAST_RECALL_PERCENT = 80
export const CHART_WEEKS = 8

export type DeckInput = {
  id: string
  name: string
  poolSize: number
  /** New words per day the forecast uses: the number in force from tomorrow. */
  newPerDay: number
  totalWords: number
}

export type ProgressInput = {
  deckId: string
  ease_factor: number
  interval_days: number
  due_date: string
  review_count: number
  last_reviewed_at: string | null
}

export type DeckLogEntry = {
  deck_id: string | null
  log_date: string
  label: StudyLogLabel
}

export type PeriodCount = { newWords: number; reviews: number }

export type Totals = {
  /** First day with a log entry, null when there is none. */
  logStart: string | null
  last7: PeriodCount
  /** Null when the log does not reach back over the whole of the previous 7 days. */
  previous7: PeriodCount | null
  studiedDays30: number
  /** Days of the last 30 the log can speak for (30, or fewer for a young log). */
  coveredDays30: number
}

export type WeekCount = PeriodCount & {
  weekStart: string
  /** The current week, or the week the log started in. */
  partial: boolean
}

export type ForecastDate =
  | { kind: 'done' }
  | { kind: 'date'; date: string }
  /** Not reached within FORECAST_HORIZON_DAYS at the recent pace. */
  | { kind: 'beyond' }
  | { kind: 'unknown'; reason: 'not-enough-data' | 'no-recent-study' | 'no-recent-new-words' }

export type DeckProgress = {
  id: string
  name: string
  total: number
  /** The three word levels are nested: graduated <= remembered <= started. */
  started: number
  remembered: number
  graduated: number
  notStarted: number
  notRemembered: number
  notGraduated: number
  allStarted: ForecastDate
  allRemembered: ForecastDate
  allGraduated: ForecastDate
}

function countPeriod(days: StudyLogDay[], from: string, to: string): PeriodCount {
  let newWords = 0
  let reviews = 0
  for (const day of days) {
    if (day.date < from || day.date > to) continue
    newWords += day.new_count
    reviews += day.review_count
  }
  return { newWords, reviews }
}

function firstDate(dates: string[]): string | null {
  return dates.reduce<string | null>((min, date) => (min === null || date < min ? date : min), null)
}

/** `days` must be the signed-in user's own log days. */
export function summarizeTotals(days: StudyLogDay[], today: string): Totals {
  const logStart = firstDate(days.map((day) => day.date))
  const from30 = addIsoDays(today, -29)
  const studied = days.filter(
    (day) => day.date >= from30 && day.date <= today && day.word_count > 0,
  )
  return {
    logStart,
    last7: countPeriod(days, addIsoDays(today, -6), today),
    previous7:
      logStart !== null && logStart <= addIsoDays(today, -13)
        ? countPeriod(days, addIsoDays(today, -13), addIsoDays(today, -7))
        : null,
    studiedDays30: studied.length,
    coveredDays30:
      logStart === null ? 0 : Math.max(0, Math.min(30, isoDayDiff(logStart, today) + 1)),
  }
}

/** Up to CHART_WEEKS Monday-based weeks ending with the current one, none before the log began. */
export function weeklyCounts(days: StudyLogDay[], today: string): WeekCount[] {
  const logStart = firstDate(days.map((day) => day.date))
  if (logStart === null) return []
  const thisWeek = mondayOf(today)
  const firstWeek = mondayOf(logStart)
  const weeks: WeekCount[] = []
  for (let back = CHART_WEEKS - 1; back >= 0; back--) {
    const weekStart = addIsoDays(thisWeek, -7 * back)
    if (weekStart < firstWeek) continue
    weeks.push({
      weekStart,
      partial: weekStart === thisWeek || weekStart < logStart,
      ...countPeriod(days, weekStart, addIsoDays(weekStart, 6)),
    })
  }
  return weeks
}

export type Pace = {
  /** Share of days in the window with at least one entry for the deck. */
  studyDayShare: number
  /** Sessions of DECK_SESSION_LIMIT words on a study day. */
  sessionsPerStudyDay: number
  newWords: number
}

/** The deck's recent pace, or why it cannot be measured. */
export function recentPace(
  entries: DeckLogEntry[],
  today: string,
): Pace | 'not-enough-data' | 'no-recent-study' {
  const first = firstDate(entries.map((entry) => entry.log_date))
  if (first === null || isoDayDiff(first, today) < FORECAST_MIN_DATA_DAYS) {
    return 'not-enough-data'
  }
  // Whole days only: today is still in progress.
  const windowStart = addIsoDays(today, -FORECAST_WINDOW_DAYS)
  const from = first > windowStart ? first : windowStart
  const recent = entries.filter((entry) => entry.log_date >= from && entry.log_date < today)
  const studyDays = new Set(recent.map((entry) => entry.log_date)).size
  if (studyDays === 0) return 'no-recent-study'
  return {
    studyDayShare: studyDays / isoDayDiff(from, today),
    sessionsPerStudyDay: Math.max(1, Math.ceil(recent.length / studyDays / DECK_SESSION_LIMIT)),
    newWords: recent.filter((entry) => entry.label === 'new').length,
  }
}

/**
 * A deck paused for longer than FORECAST_LOG_DAYS has no entries left to read; its progress
 * rows still show that it was studied, just not lately.
 */
function pausedSinceBeforeWindow(rows: ProgressInput[], today: string): boolean {
  const lastReviews = rows.flatMap((row) =>
    row.last_reviewed_at ? [helsinkiIsoDate(new Date(row.last_reviewed_at))] : [],
  )
  return (
    lastReviews.length > 0 &&
    lastReviews.every((date) => isoDayDiff(date, today) > FORECAST_WINDOW_DAYS)
  )
}

/** Spread study days evenly; day 0 (today) is one of them. */
function isStudyDay(day: number, share: number): boolean {
  return Math.floor(day * share + 1e-9) > Math.floor((day - 1) * share + 1e-9)
}

/** Out of every ten answers: eight easy, one good, one forgot (FORECAST_RECALL_PERCENT). */
function assumedAnswers(): () => number {
  let count = 0
  return () => {
    const position = count++ % 10
    if (position === 4) return 1
    if (position === 9) return 2
    return 0
  }
}

function toSimCard(row: ProgressInput, today: string): SimCard {
  return {
    easeFactor: row.ease_factor,
    intervalDays: row.interval_days,
    reviewCount: row.review_count,
    dueDay: isoDayDiff(today, row.due_date),
    lastReviewDay: row.last_reviewed_at
      ? isoDayDiff(today, helsinkiIsoDate(new Date(row.last_reviewed_at)))
      : null,
  }
}

export function deckProgress(
  deck: DeckInput,
  rows: ProgressInput[],
  entries: DeckLogEntry[],
  today: string,
): DeckProgress {
  const total = Math.max(deck.totalWords, rows.length)
  const started = rows.length
  const remembered = rows.filter((row) => isRemembered(row.interval_days)).length
  const graduated = rows.filter((row) => isGraduated(row.interval_days)).length
  const notStarted = total - started
  const base = {
    id: deck.id,
    name: deck.name,
    total,
    started,
    remembered,
    graduated,
    notStarted,
    notRemembered: total - remembered,
    notGraduated: total - graduated,
  }
  const startedDone: ForecastDate | null = notStarted === 0 ? { kind: 'done' } : null
  const rememberedDone: ForecastDate | null = remembered === total ? { kind: 'done' } : null
  const graduatedDone: ForecastDate | null = graduated === total ? { kind: 'done' } : null

  const unknown = (reason: Extract<ForecastDate, { kind: 'unknown' }>['reason']): DeckProgress => ({
    ...base,
    allStarted: startedDone ?? { kind: 'unknown', reason },
    allRemembered: rememberedDone ?? { kind: 'unknown', reason },
    allGraduated: graduatedDone ?? { kind: 'unknown', reason },
  })

  if (startedDone && rememberedDone && graduatedDone) {
    return {
      ...base,
      allStarted: startedDone,
      allRemembered: rememberedDone,
      allGraduated: graduatedDone,
    }
  }
  const pace = recentPace(entries, today)
  if (typeof pace === 'string') {
    const paused = entries.length === 0 && pausedSinceBeforeWindow(rows, today)
    return unknown(paused ? 'no-recent-study' : pace)
  }
  if (notStarted > 0 && pace.newWords === 0) return unknown('no-recent-new-words')

  const result = simulateDeck({
    cards: rows.map((row) => toSimCard(row, today)),
    notStarted,
    poolSize: deck.poolSize,
    perDay: deck.newPerDay,
    horizonDays: FORECAST_HORIZON_DAYS,
    sessionsOnDay: (day) =>
      isStudyDay(day, pace.studyDayShare) ? pace.sessionsPerStudyDay : 0,
    sessionLimit: DECK_SESSION_LIMIT,
    wrongCount: assumedAnswers(),
    stopWhenAllReached: true,
  })
  const toForecast = (day: number | null): ForecastDate =>
    day === null ? { kind: 'beyond' } : { kind: 'date', date: addIsoDays(today, day) }

  return {
    ...base,
    allStarted: startedDone ?? toForecast(result.allStartedDay),
    allRemembered: rememberedDone ?? toForecast(result.allRememberedDay),
    allGraduated: graduatedDone ?? toForecast(result.allReachedDay),
  }
}

function groupBy<T, K>(items: T[], key: (item: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>()
  for (const item of items) {
    const group = groups.get(key(item))
    if (group) group.push(item)
    else groups.set(key(item), [item])
  }
  return groups
}

/** Decks the user has started, in the order given. */
export function studiedDecks(
  decks: DeckInput[],
  rows: ProgressInput[],
  entries: DeckLogEntry[],
  today: string,
): DeckProgress[] {
  const rowsByDeck = groupBy(rows, (row) => row.deckId)
  const entriesByDeck = groupBy(entries, (entry) => entry.deck_id)
  return decks
    .filter((deck) => rowsByDeck.has(deck.id))
    .map((deck) =>
      deckProgress(deck, rowsByDeck.get(deck.id) ?? [], entriesByDeck.get(deck.id) ?? [], today),
    )
}

/** Whole percent, rounded down so 100 is shown only when nothing is left. */
export function percentLabel(part: number, total: number): string {
  if (total <= 0 || part <= 0) return '0%'
  const percent = Math.floor((part / total) * 100)
  return percent === 0 ? '<1%' : `${percent}%`
}
