import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import type { StudyLogDay, StudyLogEntry } from '../types/database.ts'
import {
  canPracticeOwnToday,
  defaultStudyLogFilter,
  defaultStudyLogTableFilters,
  entriesAfterFilterOrDateChange,
  entriesToVocabTableItems,
  filterStudyLogEntries,
  hasActiveStudyLogTableFilters,
  isOwnStudyLogFilter,
  resolveStudyLogUserId,
  studyLogDateOptions,
  studyLogDaySummary,
  studyLogDeckKey,
  studyLogDeckOptions,
  studyLogEntriesSummary,
  studyLogLabelText,
  studyLogLearnerLabel,
  studyLogTableEmptyMessage,
  studyLogUserLabel,
  usersAfterLoadFailure,
} from './studyLogUi.ts'
import {
  FILE_PRACTICE_TODAY_SOURCE,
  readFilePracticePreset,
  todayPracticeLocationState,
} from './filePracticePreset.ts'

const ME = '99999999-9999-4999-8999-999999999999'
const OTHER = '11111111-1111-4111-8111-111111111111'
const TODAY = '2026-12-19'

function day(partial: Partial<StudyLogDay> & Pick<StudyLogDay, 'date'>): StudyLogDay {
  return {
    word_count: 1,
    new_count: 1,
    review_count: 0,
    ...partial,
  }
}

describe('study log user filter', () => {
  it('defaults to the signed-in user', () => {
    assert.equal(defaultStudyLogFilter(), 'me')
    assert.equal(resolveStudyLogUserId(defaultStudyLogFilter(), ME), ME)
  })

  it('maps all to null and a picked user to that id', () => {
    assert.equal(resolveStudyLogUserId('all', ME), null)
    assert.equal(resolveStudyLogUserId(OTHER, ME), OTHER)
    assert.equal(isOwnStudyLogFilter('me', ME), true)
    assert.equal(isOwnStudyLogFilter(ME, ME), true)
    assert.equal(isOwnStudyLogFilter('all', ME), false)
    assert.equal(isOwnStudyLogFilter(OTHER, ME), false)
  })

  it('shows Me for the current user and display_name for others, never an email', () => {
    assert.equal(studyLogUserLabel({ user_id: ME, display_name: 'me' }, ME), 'Me')
    assert.equal(studyLogUserLabel({ user_id: OTHER, display_name: 'anna' }, ME), 'anna')
    assert.equal(studyLogUserLabel({ user_id: OTHER, display_name: '  ' }, ME), 'user')
    assert.doesNotMatch(studyLogUserLabel({ user_id: OTHER, display_name: 'anna' }, ME), /@/)
  })
})

describe('study log date selection', () => {
  it('always offers today, then older days that have entries', () => {
    const days = [day({ date: '2026-12-18' }), day({ date: '2026-12-10' })]
    assert.deepEqual(studyLogDateOptions(days, TODAY), [TODAY, '2026-12-18', '2026-12-10'])
  })

  it('does not duplicate today when today already has entries', () => {
    const days = [day({ date: TODAY, word_count: 4 }), day({ date: '2026-12-18' })]
    assert.deepEqual(studyLogDateOptions(days, TODAY), [TODAY, '2026-12-18'])
  })

  it('returns a zero summary when the selected day has no entries', () => {
    assert.deepEqual(studyLogDaySummary([], TODAY), {
      date: TODAY,
      word_count: 0,
      new_count: 0,
      review_count: 0,
    })
    assert.equal(studyLogDaySummary([day({ date: TODAY, word_count: 3 })], TODAY).word_count, 3)
  })
})

describe('practice today button', () => {
  const base = {
    selectedDate: TODAY,
    today: TODAY,
    filter: 'me' as const,
    currentUserId: ME,
    ownTodayWordCount: 2,
  }

  it('shows only for own Helsinki today when there are words', () => {
    assert.equal(canPracticeOwnToday(base), true)
    assert.equal(canPracticeOwnToday({ ...base, filter: ME }), true)
  })

  it('hides for older days, other users, everybody, and empty today', () => {
    assert.equal(canPracticeOwnToday({ ...base, selectedDate: '2026-12-18' }), false)
    assert.equal(canPracticeOwnToday({ ...base, filter: OTHER }), false)
    assert.equal(canPracticeOwnToday({ ...base, filter: 'all' }), false)
    assert.equal(canPracticeOwnToday({ ...base, ownTodayWordCount: 0 }), false)
  })
})

describe('log entries for VocabTable', () => {
  it('keeps word, meaning, deck and new/review labels', () => {
    const entries: StudyLogEntry[] = [
      {
        id: 'e1',
        user_id: ME,
        vocab_item_id: OTHER,
        deck_id: 'd1',
        finnish_word: 'talo',
        translation: 'house',
        deck_name: 'Koti',
        label: 'new',
        log_date: TODAY,
        created_at: '2026-12-19T10:00:00Z',
      },
      {
        id: 'e2',
        user_id: ME,
        vocab_item_id: OTHER,
        deck_id: 'd1',
        finnish_word: 'kissa',
        translation: 'cat',
        deck_name: 'Koti',
        label: 'review',
        log_date: TODAY,
        created_at: '2026-12-19T11:00:00Z',
      },
    ]
    assert.deepEqual(entriesToVocabTableItems(entries), [
      {
        id: 'e1',
        finnish_word: 'talo',
        translation: 'house',
        deck_name: 'Koti',
        label: 'new',
      },
      {
        id: 'e2',
        finnish_word: 'kissa',
        translation: 'cat',
        deck_name: 'Koti',
        label: 'review',
      },
    ])
    assert.equal(studyLogLabelText('new'), 'new')
    assert.equal(studyLogLabelText('review'), 'review')
  })

  it('in the all-users view, names who studied each word so identical words stay distinct', () => {
    const users = [
      { user_id: ME, display_name: 'me' },
      { user_id: OTHER, display_name: 'anna' },
    ]
    const entries: StudyLogEntry[] = [
      {
        id: 'e1',
        user_id: ME,
        vocab_item_id: OTHER,
        deck_id: 'd1',
        finnish_word: 'talo',
        translation: 'house',
        deck_name: 'Koti',
        label: 'new',
        log_date: TODAY,
        created_at: '2026-12-19T10:00:00Z',
      },
      {
        id: 'e2',
        user_id: OTHER,
        vocab_item_id: OTHER,
        deck_id: 'd2',
        finnish_word: 'talo',
        translation: 'house',
        deck_name: 'Koti',
        label: 'new',
        log_date: TODAY,
        created_at: '2026-12-19T10:05:00Z',
      },
    ]
    const items = entriesToVocabTableItems(entries, {
      showLearner: true,
      currentUserId: ME,
      users,
    })
    assert.equal(items[0].learner_name, 'Me')
    assert.equal(items[1].learner_name, 'anna')
    assert.equal(studyLogLearnerLabel(ME, ME, users), 'Me')
    assert.equal(studyLogLearnerLabel(OTHER, ME, users), 'anna')
    assert.equal(
      entriesToVocabTableItems(entries)[0].learner_name,
      undefined,
    )
  })
})

describe('study log load recovery', () => {
  it('keeps the previous user list when loading fails', () => {
    const previous = [{ user_id: OTHER, display_name: 'anna' }]
    assert.deepEqual(usersAfterLoadFailure(previous), previous)
  })

  it('clears shown entries when the filter or date changes', () => {
    assert.deepEqual(entriesAfterFilterOrDateChange(), [])
  })
})

describe('file practice preset from today log', () => {
  const lines = [
    { lineNumber: 1, finnishWord: 'talo', translation: 'house' },
    { lineNumber: 2, finnishWord: 'kissa', translation: 'cat' },
  ]

  it('accepts a today-log preset and rejects other state', () => {
    assert.deepEqual(readFilePracticePreset(todayPracticeLocationState(lines)), {
      source: FILE_PRACTICE_TODAY_SOURCE,
      lines,
    })
    assert.equal(readFilePracticePreset(null), null)
    assert.equal(readFilePracticePreset({ source: 'file', lines }), null)
    assert.equal(readFilePracticePreset({ source: FILE_PRACTICE_TODAY_SOURCE, lines: [] }), null)
    assert.equal(
      readFilePracticePreset({
        source: FILE_PRACTICE_TODAY_SOURCE,
        lines: [{ finnishWord: 'talo' }],
      }),
      null,
    )
  })
})

function logEntry(
  partial: Partial<StudyLogEntry> & Pick<StudyLogEntry, 'id' | 'finnish_word' | 'translation'>,
): StudyLogEntry {
  return {
    user_id: ME,
    vocab_item_id: OTHER,
    deck_id: 'd1',
    deck_name: 'Koti',
    label: 'new',
    log_date: TODAY,
    created_at: '2026-12-19T10:00:00Z',
    ...partial,
  }
}

describe('study log table filters', () => {
  const entries: StudyLogEntry[] = [
    logEntry({
      id: 'e1',
      finnish_word: 'päivä',
      translation: 'ngày',
      deck_id: 'd1',
      deck_name: 'Aika',
      label: 'new',
    }),
    logEntry({
      id: 'e2',
      finnish_word: 'kissa',
      translation: 'mèo',
      deck_id: 'd1',
      deck_name: 'Aika',
      label: 'review',
    }),
    logEntry({
      id: 'e3',
      finnish_word: 'talo',
      translation: 'nhà',
      deck_id: 'd2',
      deck_name: 'Koti',
      label: 'new',
    }),
    logEntry({
      id: 'e4',
      finnish_word: 'yö',
      translation: 'đêm',
      deck_id: 'd2',
      deck_name: 'Koti',
      label: 'review',
    }),
  ]

  it('lists unique decks from the current day rows', () => {
    assert.deepEqual(studyLogDeckOptions(entries), [
      { key: 'd1', name: 'Aika' },
      { key: 'd2', name: 'Koti' },
    ])
    assert.equal(studyLogDeckKey({ deck_id: null, deck_name: 'Koti' }), 'name:Koti')
  })

  it('filters by deck and by new/review, and combines both', () => {
    const byDeck = filterStudyLogEntries(entries, {
      ...defaultStudyLogTableFilters(),
      deckKey: 'd2',
    })
    assert.deepEqual(
      byDeck.map((entry) => entry.id),
      ['e3', 'e4'],
    )

    const byLabel = filterStudyLogEntries(entries, {
      ...defaultStudyLogTableFilters(),
      label: 'review',
    })
    assert.deepEqual(
      byLabel.map((entry) => entry.id),
      ['e2', 'e4'],
    )

    const combined = filterStudyLogEntries(entries, {
      deckKey: 'd2',
      label: 'new',
      query: '',
    })
    assert.deepEqual(
      combined.map((entry) => entry.id),
      ['e3'],
    )
  })

  it('searches word or meaning without requiring diacritics', () => {
    assert.deepEqual(
      filterStudyLogEntries(entries, { ...defaultStudyLogTableFilters(), query: 'paiva' }).map(
        (entry) => entry.id,
      ),
      ['e1'],
    )
    assert.deepEqual(
      filterStudyLogEntries(entries, { ...defaultStudyLogTableFilters(), query: 'nha' }).map(
        (entry) => entry.id,
      ),
      ['e3'],
    )
    assert.deepEqual(
      filterStudyLogEntries(entries, { ...defaultStudyLogTableFilters(), query: 'dem' }).map(
        (entry) => entry.id,
      ),
      ['e4'],
    )
    assert.deepEqual(
      filterStudyLogEntries(entries, { ...defaultStudyLogTableFilters(), query: 'yo' }).map(
        (entry) => entry.id,
      ),
      ['e4'],
    )
  })

  it('updates counts from the filtered rows and reports an empty filter result', () => {
    const filtered = filterStudyLogEntries(entries, {
      deckKey: 'd1',
      label: 'new',
      query: 'paiva',
    })
    assert.deepEqual(studyLogEntriesSummary(filtered), {
      word_count: 1,
      new_count: 1,
      review_count: 0,
    })
    assert.equal(hasActiveStudyLogTableFilters(defaultStudyLogTableFilters()), false)
    assert.equal(
      hasActiveStudyLogTableFilters({ deckKey: null, label: null, query: '  talo' }),
      true,
    )
    assert.equal(
      studyLogTableEmptyMessage({
        unfilteredCount: 4,
        filteredCount: 0,
        filtersActive: true,
      }),
      'Không có từ nào khớp với bộ lọc.',
    )
    assert.equal(
      studyLogTableEmptyMessage({
        unfilteredCount: 0,
        filteredCount: 0,
        filtersActive: false,
      }),
      'Ngày này chưa có từ nào trong nhật ký.',
    )
  })
})

describe('study log UI wiring', () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

  it('StudyLogPage uses the task 057 read helpers and does not write the log', () => {
    const source = read('../pages/StudyLogPage.tsx')
    assert.match(source, /studyLog\.today/)
    assert.match(source, /studyLog\.listDays/)
    assert.match(source, /studyLog\.listEntries/)
    assert.match(source, /studyLog\.listUsers/)
    assert.match(source, /studyLog\.listOwnTodayPracticeLines/)
    assert.doesNotMatch(source, /studyLog\.logCard/)
    assert.match(source, /VocabTable/)
    assert.match(source, /studyLogUserLabel/)
    assert.doesNotMatch(source, /email/)
    assert.match(source, /usersAfterLoadFailure/)
    assert.match(source, /entriesAfterFilterOrDateChange/)
    assert.match(source, /showLearner=\{filter === 'all'\}/)
  })

  it('StudyLogPage filters the table without changing today practice', () => {
    const source = read('../pages/StudyLogPage.tsx')
    assert.match(source, /filterStudyLogEntries/)
    assert.match(source, /defaultStudyLogTableFilters/)
    assert.match(source, /Bỏ lọc/)
    assert.match(source, /Tìm từ hoặc nghĩa/)
    assert.match(source, /ownTodayWordCount: unfilteredWordCount/)
    assert.match(source, /setTableFilters\(defaultStudyLogTableFilters\(\)\)/)
    assert.match(source, /changeLearner/)
    assert.match(source, /changeDate/)
  })

  it('FilePracticePage can load a preset without importing the study log', () => {
    const source = read('../pages/FilePracticePage.tsx')
    assert.match(source, /readFilePracticePreset/)
    assert.doesNotMatch(source, /studyLogService/)
    assert.doesNotMatch(source, /from '\.\.\/lib\/studyLog'/)
    assert.doesNotMatch(source, /lib\/supabase/)
  })
})
