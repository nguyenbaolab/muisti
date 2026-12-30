import type { StudyLogDay, StudyLogEntry, StudyLogLabel, StudyLogUser } from '../types/database'
import { foldedIncludes } from './foldSearch'
import { isIsoDate } from './helsinkiDate'

export type StudyLogTableItem = {
  id: string
  finnish_word: string
  translation: string
  deck_name: string
  label: StudyLogLabel
  learner_name?: string
}

/** Filter value: own log, everybody, or one user's id. */
export type StudyLogFilter = 'me' | 'all' | string

export function defaultStudyLogFilter(): StudyLogFilter {
  return 'me'
}

/** Map the UI filter to the study-log API: own id, null for everybody, or a specific user. */
export function resolveStudyLogUserId(
  filter: StudyLogFilter,
  currentUserId: string,
): string | null {
  if (filter === 'all') return null
  if (filter === 'me') return currentUserId
  return filter
}

export function isOwnStudyLogFilter(filter: StudyLogFilter, currentUserId: string): boolean {
  return filter === 'me' || filter === currentUserId
}

/** Today first, then days that have entries (newest first), without duplicates. */
export function studyLogDateOptions(days: StudyLogDay[], today: string): string[] {
  const dates = [today]
  for (const day of days) {
    if (day.date !== today && isIsoDate(day.date) && !dates.includes(day.date)) {
      dates.push(day.date)
    }
  }
  return dates
}

export function studyLogDaySummary(days: StudyLogDay[], date: string): StudyLogDay {
  return (
    days.find((day) => day.date === date) ?? {
      date,
      word_count: 0,
      new_count: 0,
      review_count: 0,
    }
  )
}

/**
 * Practice is offered for any Helsinki day (today or earlier) that has the signed-in
 * user's own words. The learner filter does not matter: "all" and other people still
 * practice only the caller's words. A day with none of the caller's words has no button.
 */
export function canPracticeOwnDay(options: {
  selectedDate: string
  today: string
  ownWordCount: number
}): boolean {
  return (
    isIsoDate(options.selectedDate) &&
    options.selectedDate <= options.today &&
    options.ownWordCount > 0
  )
}

/** Today keeps the original label; older days name the Helsinki date the page already shows. */
export function studyLogPracticeButtonLabel(selectedDate: string, today: string): string {
  return selectedDate === today ? 'Luyện từ hôm nay' : `Luyện từ ngày ${selectedDate}`
}

/**
 * If the last render still showed "today" and Helsinki midnight has passed, practice
 * the new live today. After a re-render the button names the old date, so practice that date.
 */
export function resolvePracticeDate(options: {
  selectedDate: string
  openedToday: string
  liveToday: string
}): string {
  if (options.selectedDate === options.openedToday) return options.liveToday
  return options.selectedDate
}

export function ownWordCountForDate(ownDays: StudyLogDay[], date: string): number {
  return studyLogDaySummary(ownDays, date).word_count
}

/**
 * A practice fetch started for one day must not open a session after the user picked
 * another day, including while the log is still loading.
 */
export function isCurrentPracticeRequest(options: {
  requestDate: string
  selectedDate: string
  requestId: number
  currentRequestId: number
}): boolean {
  return (
    options.requestId === options.currentRequestId && options.requestDate === options.selectedDate
  )
}

export function studyLogLabelText(label: StudyLogLabel): string {
  return label === 'new' ? 'new' : 'review'
}

export function studyLogUserLabel(
  user: Pick<StudyLogUser, 'user_id' | 'display_name'>,
  currentUserId: string,
): string {
  if (user.user_id === currentUserId) return 'Me'
  const name = user.display_name.trim()
  return name || 'user'
}

/** Who studied a word in the all-users view. Never uses or shows a full email. */
export function studyLogLearnerLabel(
  userId: string,
  currentUserId: string,
  users: Pick<StudyLogUser, 'user_id' | 'display_name'>[],
): string {
  if (userId === currentUserId) return 'Me'
  const match = users.find((user) => user.user_id === userId)
  return match ? studyLogUserLabel(match, currentUserId) : 'user'
}

export function entriesToVocabTableItems(
  entries: StudyLogEntry[],
  options: {
    showLearner?: boolean
    currentUserId?: string
    users?: Pick<StudyLogUser, 'user_id' | 'display_name'>[]
  } = {},
): StudyLogTableItem[] {
  return entries.map((entry) => ({
    id: entry.id,
    finnish_word: entry.finnish_word,
    translation: entry.translation,
    deck_name: entry.deck_name,
    label: entry.label,
    ...(options.showLearner && options.currentUserId
      ? {
          learner_name: studyLogLearnerLabel(
            entry.user_id,
            options.currentUserId,
            options.users ?? [],
          ),
        }
      : {}),
  }))
}

/** Keep the previous user list when a reload fails so a selected user id still has a label. */
export function usersAfterLoadFailure(previousUsers: StudyLogUser[]): StudyLogUser[] {
  return previousUsers
}

/** Drop the visible rows as soon as the filter or date changes. */
export function entriesAfterFilterOrDateChange(): StudyLogEntry[] {
  return []
}

/**
 * Table filters on /log: deck, word type (label; null = every word), and word/meaning search.
 * The word type is a view the user switches between, so it starts on new words.
 */
export type StudyLogTableFilters = {
  deckKey: string | null
  label: StudyLogLabel | null
  query: string
}

export function defaultStudyLogTableFilters(): StudyLogTableFilters {
  return { deckKey: null, label: 'new', query: '' }
}

/** Stable deck identity for filter buttons. Falls back to the snapshot name if deck_id is missing. */
export function studyLogDeckKey(entry: Pick<StudyLogEntry, 'deck_id' | 'deck_name'>): string {
  return entry.deck_id ?? `name:${entry.deck_name}`
}

export function studyLogDeckOptions(
  entries: StudyLogEntry[],
): { key: string; name: string }[] {
  const seen = new Map<string, string>()
  for (const entry of entries) {
    const key = studyLogDeckKey(entry)
    if (!seen.has(key)) seen.set(key, entry.deck_name)
  }
  return [...seen.entries()]
    .map(([key, name]) => ({ key, name }))
    .sort((a, b) => a.name.localeCompare(b.name, 'fi'))
}

/** Deck or search narrowing. The word-type view is not counted: «Bỏ lọc» leaves it alone. */
export function hasActiveStudyLogTableFilters(filters: StudyLogTableFilters): boolean {
  return Boolean(filters.deckKey || filters.query.trim())
}

/**
 * Filter the already-loaded day/learner rows. Deck, label and search combine with AND.
 * Search matches Finnish word or meaning after accent folding.
 */
export function filterStudyLogEntries(
  entries: StudyLogEntry[],
  filters: StudyLogTableFilters,
): StudyLogEntry[] {
  return entries.filter((entry) => {
    if (filters.deckKey && studyLogDeckKey(entry) !== filters.deckKey) return false
    if (filters.label && entry.label !== filters.label) return false
    if (
      filters.query.trim() &&
      !foldedIncludes(entry.finnish_word, filters.query) &&
      !foldedIncludes(entry.translation, filters.query)
    ) {
      return false
    }
    return true
  })
}

export function studyLogEntriesSummary(entries: StudyLogEntry[]): {
  word_count: number
  new_count: number
  review_count: number
} {
  let new_count = 0
  let review_count = 0
  for (const entry of entries) {
    if (entry.label === 'new') new_count += 1
    else review_count += 1
  }
  return { word_count: entries.length, new_count, review_count }
}

/** Why the table is empty. `matchingCount` is the rows left by deck and search, any word type. */
export function studyLogTableEmptyMessage(options: {
  unfilteredCount: number
  matchingCount: number
  label: StudyLogLabel | null
  filtersActive: boolean
}): string {
  if (options.unfilteredCount === 0) return 'Ngày này chưa có từ nào trong nhật ký.'
  if (options.matchingCount === 0 || options.label === null) {
    return 'Không có từ nào khớp với bộ lọc.'
  }
  const words = options.label === 'new' ? 'từ mới' : 'từ ôn lại'
  return options.filtersActive
    ? `Không có ${words} nào khớp với bộ lọc.`
    : `Ngày này không có ${words}.`
}

/** The today-only button for new words. `count` is null while it is unknown. */
export function newWordsPracticeButtonLabel(count: number | null): string {
  return count === null ? 'Luyện từ mới hôm nay' : `Luyện từ mới hôm nay (${count})`
}
