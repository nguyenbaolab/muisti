import type { StudyLogDay, StudyLogEntry, StudyLogLabel, StudyLogUser } from '../types/database'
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
 * "Luyện từ hôm nay" is only for the signed-in user's Helsinki today, and only when
 * that day has words. Older days and other people's lists never qualify.
 */
export function canPracticeOwnToday(options: {
  selectedDate: string
  today: string
  filter: StudyLogFilter
  currentUserId: string
  ownTodayWordCount: number
}): boolean {
  return (
    options.selectedDate === options.today &&
    isOwnStudyLogFilter(options.filter, options.currentUserId) &&
    options.ownTodayWordCount > 0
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
