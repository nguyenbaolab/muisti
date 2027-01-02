import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import type { StudyLogDay, StudyLogEntry } from '../types/database.ts'
import {
  canPracticeOwnDay,
  defaultStudyLogFilter,
  defaultStudyLogTableFilters,
  entriesAfterFilterOrDateChange,
  entriesToVocabTableItems,
  filterStudyLogEntries,
  hasActiveStudyLogTableFilters,
  isCurrentPracticeRequest,
  isOwnStudyLogFilter,
  newWordsPracticeButtonLabel,
  ownWordCountForDate,
  resolveStudyLogUserId,
  studyLogDateOptions,
  studyLogDaySummary,
  studyLogDeckKey,
  studyLogDeckOptions,
  studyLogEntriesSummary,
  studyLogLabelText,
  studyLogLearnerLabel,
  resolvePracticeDate,
  studyLogPracticeButtonLabel,
  studyLogTableEmptyMessage,
  studyLogUserLabel,
  usersAfterLoadFailure,
} from './studyLogUi.ts'
import {
  FILE_PRACTICE_LOG_SOURCE,
  FILE_PRACTICE_TODAY_SOURCE,
  filePracticeLogCaption,
  filePracticePresetKey,
  logPracticeLocationState,
  readFilePracticePreset,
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

describe('practice log-day button', () => {
  const base = {
    selectedDate: TODAY,
    today: TODAY,
    ownWordCount: 2,
  }

  it('shows for Helsinki today when the signed-in user has words', () => {
    assert.equal(canPracticeOwnDay(base), true)
    assert.equal(studyLogPracticeButtonLabel(TODAY, TODAY), 'Luyện từ hôm nay')
  })

  it('shows for an older day that has own words, and names that date', () => {
    assert.equal(canPracticeOwnDay({ ...base, selectedDate: '2026-12-18' }), true)
    assert.equal(studyLogPracticeButtonLabel('2026-12-18', TODAY), 'Luyện từ ngày 18/12/2026')
  })

  it('hides when the selected day has none of the caller\'s words, including future dates', () => {
    assert.equal(canPracticeOwnDay({ ...base, ownWordCount: 0 }), false)
    assert.equal(
      canPracticeOwnDay({ selectedDate: '2026-12-18', today: TODAY, ownWordCount: 0 }),
      false,
    )
    assert.equal(
      canPracticeOwnDay({ selectedDate: '2026-12-20', today: TODAY, ownWordCount: 3 }),
      false,
    )
  })

  it('counts only the caller\'s days, not the currently displayed learner list', () => {
    const ownDays = [day({ date: '2026-12-18', word_count: 4 })]
    const everybodyDays = [
      day({ date: TODAY, word_count: 9 }),
      day({ date: '2026-12-18', word_count: 20 }),
    ]
    assert.equal(ownWordCountForDate(ownDays, TODAY), 0)
    assert.equal(ownWordCountForDate(ownDays, '2026-12-18'), 4)
    assert.equal(ownWordCountForDate(everybodyDays, TODAY), 9)
    assert.equal(
      canPracticeOwnDay({
        selectedDate: TODAY,
        today: TODAY,
        ownWordCount: ownWordCountForDate(ownDays, TODAY),
      }),
      false,
    )
  })

  it('follows the new Helsinki day after midnight when the page stayed on today', () => {
    assert.equal(
      resolvePracticeDate({
        selectedDate: '2026-12-27',
        openedToday: '2026-12-27',
        liveToday: '2026-12-28',
      }),
      '2026-12-28',
    )
    assert.equal(
      resolvePracticeDate({
        selectedDate: '2026-12-18',
        openedToday: '2026-12-27',
        liveToday: '2026-12-28',
      }),
      '2026-12-18',
    )
    assert.equal(
      resolvePracticeDate({
        selectedDate: '2026-12-27',
        openedToday: '2026-12-28',
        liveToday: '2026-12-28',
      }),
      '2026-12-27',
    )
  })

  it('drops a practice fetch after the selected day changes, including while loading', () => {
    assert.equal(
      isCurrentPracticeRequest({
        requestDate: '2026-12-18',
        selectedDate: '2026-12-18',
        requestId: 2,
        currentRequestId: 2,
      }),
      true,
    )
    assert.equal(
      isCurrentPracticeRequest({
        requestDate: '2026-12-18',
        selectedDate: '2026-12-17',
        requestId: 2,
        currentRequestId: 3,
      }),
      false,
    )
    assert.equal(
      isCurrentPracticeRequest({
        requestDate: TODAY,
        selectedDate: TODAY,
        requestId: 1,
        currentRequestId: 2,
      }),
      false,
    )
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

describe('file practice preset from the study log', () => {
  const lines = [
    { lineNumber: 1, finnishWord: 'talo', translation: 'house' },
    { lineNumber: 2, finnishWord: 'kissa', translation: 'cat' },
  ]
  const olderLines = [{ lineNumber: 1, finnishWord: 'kirja', translation: 'book' }]

  it('accepts a log-day preset and rejects other state', () => {
    assert.deepEqual(readFilePracticePreset(logPracticeLocationState(lines, TODAY), TODAY), {
      source: FILE_PRACTICE_LOG_SOURCE,
      date: TODAY,
      lines,
    })
    assert.equal(readFilePracticePreset(null, TODAY), null)
    assert.equal(readFilePracticePreset({ source: 'file', lines }, TODAY), null)
    assert.equal(
      readFilePracticePreset({ source: FILE_PRACTICE_LOG_SOURCE, date: TODAY, lines: [] }, TODAY),
      null,
    )
    assert.equal(
      readFilePracticePreset(
        {
          source: FILE_PRACTICE_LOG_SOURCE,
          date: TODAY,
          lines: [{ finnishWord: 'talo' }],
        },
        TODAY,
      ),
      null,
    )
    assert.equal(
      readFilePracticePreset({ source: FILE_PRACTICE_LOG_SOURCE, lines }, TODAY),
      null,
    )
  })

  it('still opens an older today-log session that omitted the date', () => {
    assert.deepEqual(
      readFilePracticePreset({ source: FILE_PRACTICE_TODAY_SOURCE, lines }, TODAY),
      { source: FILE_PRACTICE_TODAY_SOURCE, date: TODAY, lines },
    )
  })

  it('reload restores the same day words, and a later day is a different session', () => {
    const dayA = logPracticeLocationState(olderLines, '2026-12-18')
    const dayB = logPracticeLocationState(lines, '2026-12-17')
    assert.deepEqual(readFilePracticePreset(dayA, TODAY)?.lines, olderLines)
    assert.equal(readFilePracticePreset(dayA, TODAY)?.date, '2026-12-18')
    assert.notEqual(filePracticePresetKey(dayA), filePracticePresetKey(dayB))
    assert.equal(
      filePracticeLogCaption('2026-12-18', TODAY, 1),
      'Từ ngày 18/12/2026 — 1 từ. Không ghi database.',
    )
    assert.equal(filePracticeLogCaption(TODAY, TODAY, 2), 'Từ hôm nay — 2 từ. Không ghi database.')
  })

  it('keeps a new-words session apart from the all-words session of the same day', () => {
    const all = logPracticeLocationState(lines, TODAY)
    const newOnly = logPracticeLocationState(lines, TODAY, { newOnly: true })
    assert.equal(readFilePracticePreset(newOnly, TODAY)?.newOnly, true)
    assert.equal(readFilePracticePreset(all, TODAY)?.newOnly, undefined)
    assert.notEqual(filePracticePresetKey(all), filePracticePresetKey(newOnly))
    assert.equal(
      filePracticeLogCaption(TODAY, TODAY, 2, true),
      'Từ mới hôm nay — 2 từ. Không ghi database.',
    )
    assert.equal(
      filePracticeLogCaption('2026-12-18', TODAY, 2, true),
      'Từ mới ngày 18/12/2026 — 2 từ. Không ghi database.',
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

  const everyType = { ...defaultStudyLogTableFilters(), label: null }

  it('lists unique decks from the current day rows', () => {
    assert.deepEqual(studyLogDeckOptions(entries), [
      { key: 'd1', name: 'Aika' },
      { key: 'd2', name: 'Koti' },
    ])
    assert.equal(studyLogDeckKey({ deck_id: null, deck_name: 'Koti' }), 'name:Koti')
  })

  it('filters by deck and by new/review, and combines both', () => {
    const byDeck = filterStudyLogEntries(entries, {
      ...everyType,
      deckKey: 'd2',
    })
    assert.deepEqual(
      byDeck.map((entry) => entry.id),
      ['e3', 'e4'],
    )

    const byLabel = filterStudyLogEntries(entries, {
      ...everyType,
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
      filterStudyLogEntries(entries, { ...everyType, query: 'paiva' }).map(
        (entry) => entry.id,
      ),
      ['e1'],
    )
    assert.deepEqual(
      filterStudyLogEntries(entries, { ...everyType, query: 'nha' }).map(
        (entry) => entry.id,
      ),
      ['e3'],
    )
    assert.deepEqual(
      filterStudyLogEntries(entries, { ...everyType, query: 'dem' }).map(
        (entry) => entry.id,
      ),
      ['e4'],
    )
    assert.deepEqual(
      filterStudyLogEntries(entries, { ...everyType, query: 'yo' }).map(
        (entry) => entry.id,
      ),
      ['e4'],
    )
  })

  it('starts on new words, and the word type alone does not count as a filter to clear', () => {
    assert.deepEqual(defaultStudyLogTableFilters(), { deckKey: null, label: 'new', query: '' })
    assert.deepEqual(
      filterStudyLogEntries(entries, defaultStudyLogTableFilters()).map((entry) => entry.id),
      ['e1', 'e3'],
    )
    for (const label of ['new', 'review', null] as const) {
      assert.equal(hasActiveStudyLogTableFilters({ deckKey: null, label, query: '' }), false)
    }
  })

  it('says why a word type is empty', () => {
    const base = { unfilteredCount: 3, matchingCount: 3, filtersActive: false }
    assert.equal(
      studyLogTableEmptyMessage({ ...base, label: 'new' }),
      'Ngày này không có từ mới.',
    )
    assert.equal(
      studyLogTableEmptyMessage({ ...base, label: 'review' }),
      'Ngày này không có từ ôn lại.',
    )
    assert.equal(
      studyLogTableEmptyMessage({ ...base, label: 'new', filtersActive: true }),
      'Không có từ mới nào khớp với bộ lọc.',
    )
    assert.equal(
      studyLogTableEmptyMessage({ ...base, matchingCount: 0, label: 'new', filtersActive: true }),
      'Không có từ nào khớp với bộ lọc.',
    )
  })

  it('labels the new-words button with its count once it is known', () => {
    assert.equal(newWordsPracticeButtonLabel(null), 'Luyện từ mới hôm nay')
    assert.equal(newWordsPracticeButtonLabel(0), 'Luyện từ mới hôm nay (0)')
    assert.equal(newWordsPracticeButtonLabel(7), 'Luyện từ mới hôm nay (7)')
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
        matchingCount: 0,
        label: 'new',
        filtersActive: true,
      }),
      'Không có từ nào khớp với bộ lọc.',
    )
    assert.equal(
      studyLogTableEmptyMessage({
        unfilteredCount: 0,
        matchingCount: 0,
        label: 'new',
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
    assert.match(source, /studyLog\.listOwnPracticeLines/)
    assert.doesNotMatch(source, /studyLog\.logCard/)
    assert.match(source, /VocabTable/)
    assert.match(source, /studyLogUserLabel/)
    assert.doesNotMatch(source, /email/)
    assert.match(source, /usersAfterLoadFailure/)
    assert.match(source, /entriesAfterFilterOrDateChange/)
    assert.match(source, /showLearner=\{filter === 'all'\}/)
  })

  it('StudyLogPage filters the table without changing log-day practice', () => {
    const source = read('../pages/StudyLogPage.tsx')
    assert.match(source, /filterStudyLogEntries/)
    assert.match(source, /defaultStudyLogTableFilters/)
    assert.match(source, /t\.clear/)
    assert.match(source, /common\.searchLabel/)
    assert.match(source, /ownWordCountForDate\(ownDays, selectedDate\)/)
    assert.match(source, /listOwnPracticeLines\(requestDate\)/)
    assert.match(source, /isCurrentPracticeRequest/)
    assert.match(source, /resetTableFilters\(\)/)
    assert.match(source, /listOwnNewPracticeLines\(liveToday\)/)
    assert.match(source, /changeLearner/)
    assert.match(source, /changeDate/)
    assert.match(source, /Luyện từ hôm nay|studyLogPracticeButtonLabel/)
  })

  it('FilePracticePage can load a preset without importing the study log', () => {
    const source = read('../pages/FilePracticePage.tsx')
    assert.match(source, /readFilePracticePreset/)
    assert.match(source, /filePracticePresetKey/)
    assert.match(source, /location\.key/)
    assert.doesNotMatch(source, /studyLogService/)
    assert.doesNotMatch(source, /from '\.\.\/lib\/studyLog'/)
    assert.doesNotMatch(source, /lib\/supabase/)
  })
})
