import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import type { StudyLogDay, StudyLogEntry } from '../types/database.ts'
import {
  canPracticeOwnToday,
  defaultStudyLogFilter,
  entriesToVocabTableItems,
  isOwnStudyLogFilter,
  resolveStudyLogUserId,
  studyLogDateOptions,
  studyLogDaySummary,
  studyLogLabelText,
  studyLogUserLabel,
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

  it('shows Tôi for the current user and the email local part for others', () => {
    assert.equal(studyLogUserLabel({ user_id: ME, email: 'me@example.test' }, ME), 'Tôi')
    assert.equal(studyLogUserLabel({ user_id: OTHER, email: 'anna@example.test' }, ME), 'anna')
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
  })

  it('FilePracticePage can load a preset without importing the study log', () => {
    const source = read('../pages/FilePracticePage.tsx')
    assert.match(source, /readFilePracticePreset/)
    assert.doesNotMatch(source, /studyLogService/)
    assert.doesNotMatch(source, /from '\.\.\/lib\/studyLog'/)
    assert.doesNotMatch(source, /lib\/supabase/)
  })
})
