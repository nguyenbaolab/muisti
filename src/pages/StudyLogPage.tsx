import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '../components/Button'
import { Input } from '../components/Input'
import { ErrorState, LoadingState } from '../components/PageState'
import { Select } from '../components/Select'
import { VocabTable } from '../components/VocabTable'
import { studyLog } from '../lib/studyLogService'
import {
  canPracticeOwnDay,
  defaultStudyLogFilter,
  defaultStudyLogTableFilters,
  entriesAfterFilterOrDateChange,
  entriesToVocabTableItems,
  filterStudyLogEntries,
  hasActiveStudyLogTableFilters,
  isCurrentPracticeRequest,
  newWordsPracticeButtonLabel,
  ownWordCountForDate,
  resolvePracticeDate,
  resolveStudyLogUserId,
  studyLogDateOptions,
  studyLogDaySummary,
  studyLogDeckOptions,
  studyLogPracticeButtonLabel,
  studyLogEntriesSummary,
  studyLogTableEmptyMessage,
  studyLogUserLabel,
  usersAfterLoadFailure,
  type StudyLogFilter,
  type StudyLogTableFilters,
} from '../lib/studyLogUi'
import { logPracticeLocationState } from '../lib/filePracticePreset'
import { isIsoDate } from '../lib/helsinkiDate'
import { supabase } from '../lib/supabase'
import type { StudyLogDay, StudyLogEntry, StudyLogLabel, StudyLogUser } from '../types/database'

const mutedTextClassName =
  'text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]'

const filterChipClassName =
  'rounded-base border px-3 py-1.5 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)] dark:focus-visible:outline-[var(--color-accent-dark)]'

function filterChipStateClassName(selected: boolean): string {
  return selected
    ? `${filterChipClassName} border-[var(--color-accent)] text-[var(--color-text)] dark:border-[var(--color-accent-dark)] dark:text-[var(--color-text-dark)]`
    : `${filterChipClassName} border-[var(--color-border)] text-[var(--color-text-muted)] dark:border-[var(--color-border-dark)] dark:text-[var(--color-text-muted-dark)]`
}

/** Days offered as buttons right away; older ones are behind a disclosure. */
const RECENT_DATE_COUNT = 7

const wordTypeOptions = [
  { value: 'new', label: 'Từ mới' },
  { value: null, label: 'Tất cả' },
  { value: 'review', label: 'Ôn lại' },
] as const

export function StudyLogPage() {
  const navigate = useNavigate()
  const today = studyLog.today()

  const [currentUserId, setCurrentUserId] = useState<string | null>(null)
  const [filter, setFilter] = useState<StudyLogFilter>(defaultStudyLogFilter)
  const [selectedDate, setSelectedDate] = useState(today)
  const [users, setUsers] = useState<StudyLogUser[]>([])
  const [days, setDays] = useState<StudyLogDay[]>([])
  const [ownDays, setOwnDays] = useState<StudyLogDay[]>([])
  const [entries, setEntries] = useState<StudyLogEntry[]>([])
  const [tableFilters, setTableFilters] = useState<StudyLogTableFilters>(defaultStudyLogTableFilters)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [practiceLoading, setPracticeLoading] = useState<'day' | 'new' | null>(null)
  const [practiceError, setPracticeError] = useState<string | null>(null)
  // The caller's new words of one Helsinki day; count is null when they could not be read.
  const [newWords, setNewWords] = useState<{ date: string; count: number | null } | null>(null)
  const selectedDateRef = useRef(selectedDate)
  const practiceRequestRef = useRef(0)

  useEffect(() => {
    let cancelled = false

    async function loadUser() {
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (cancelled) return
      if (!user) {
        setError('Không có phiên đăng nhập.')
        setLoading(false)
        return
      }
      setCurrentUserId(user.id)
    }

    void loadUser()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!currentUserId) return
    let cancelled = false
    const userId = resolveStudyLogUserId(filter, currentUserId)

    async function loadLog() {
      setLoading(true)
      setError(null)
      setPracticeError(null)
      setEntries(entriesAfterFilterOrDateChange())
      try {
        const ownDaysPromise =
          userId === currentUserId ? Promise.resolve(null) : studyLog.listDays(currentUserId)
        const [nextUsers, nextDays, nextEntries, extraOwnDays] = await Promise.all([
          studyLog.listUsers(),
          studyLog.listDays(userId),
          studyLog.listEntries(selectedDate, userId),
          ownDaysPromise,
        ])
        if (cancelled) return
        setUsers(nextUsers)
        setDays(nextDays)
        setOwnDays(extraOwnDays ?? nextDays)
        setEntries(nextEntries)
      } catch (err) {
        if (cancelled) return
        console.error('study log page: load failed', err)
        setUsers((previous) => usersAfterLoadFailure(previous))
        setDays([])
        setOwnDays([])
        setEntries(entriesAfterFilterOrDateChange())
        setError('Không tải được nhật ký học.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void loadLog()
    return () => {
      cancelled = true
    }
  }, [currentUserId, filter, selectedDate, reloadKey])

  // Separate from the log load: the button is about the caller's today, whatever is on screen.
  // The filter and date are only there to refresh the count whenever the page reloads.
  useEffect(() => {
    if (!currentUserId) return
    let cancelled = false

    async function loadNewWords() {
      try {
        const lines = await studyLog.listOwnNewPracticeLines(today)
        if (!cancelled) setNewWords({ date: today, count: lines.length })
      } catch (err) {
        if (cancelled) return
        console.error('study log page: new words load failed', err)
        setNewWords({ date: today, count: null })
      }
    }

    void loadNewWords()
    return () => {
      cancelled = true
    }
  }, [currentUserId, today, filter, selectedDate])

  const dateOptions = studyLogDateOptions(days, today)
  const visibleDates = dateOptions.includes(selectedDate)
    ? dateOptions
    : [...dateOptions, selectedDate]
  const recentDates = visibleDates.slice(0, RECENT_DATE_COUNT)
  if (!recentDates.includes(selectedDate)) recentDates.push(selectedDate)
  const olderDates = visibleDates.filter((date) => !recentDates.includes(date))
  const filtersActive = hasActiveStudyLogTableFilters(tableFilters)
  // Deck and search first, then the word type, so each type button shows what it would list.
  const matchingEntries = filterStudyLogEntries(entries, { ...tableFilters, label: null })
  const filteredEntries = filterStudyLogEntries(entries, tableFilters)
  const matchingSummary = studyLogEntriesSummary(matchingEntries)
  const wordTypeCounts = {
    new: matchingSummary.new_count,
    review: matchingSummary.review_count,
    all: matchingSummary.word_count,
  }
  const deckOptions = studyLogDeckOptions(entries)
  const showTableFilters = !loading && !error && entries.length > 0
  const ownWordCount = ownWordCountForDate(ownDays, selectedDate)
  const showPractice =
    !loading &&
    currentUserId !== null &&
    canPracticeOwnDay({
      selectedDate,
      today,
      ownWordCount,
    })
  const practiceButtonLabel = studyLogPracticeButtonLabel(selectedDate, today)
  const newWordsReady = newWords?.date === today
  const newWordCount = newWordsReady ? newWords.count : null
  const newWordsBlockedReason = !newWordsReady
    ? null
    : newWordCount === null
      ? 'Không đếm được từ mới hôm nay. Tải lại trang để thử lại.'
      : newWordCount === 0
        ? 'Hôm nay bạn chưa học từ mới nào.'
        : null

  async function startLogPractice() {
    const clickedDate = selectedDate
    const liveToday = studyLog.today()
    const requestDate = resolvePracticeDate({
      selectedDate: clickedDate,
      openedToday: today,
      liveToday,
    })
    const requestId = ++practiceRequestRef.current
    setPracticeLoading('day')
    setPracticeError(null)
    try {
      const lines = await studyLog.listOwnPracticeLines(requestDate)
      if (
        !isCurrentPracticeRequest({
          requestDate: clickedDate,
          selectedDate: selectedDateRef.current,
          requestId,
          currentRequestId: practiceRequestRef.current,
        })
      ) {
        return
      }
      if (lines.length === 0) {
        setPracticeError(
          requestDate === liveToday
            ? 'Hôm nay chưa có từ nào để luyện.'
            : 'Ngày này chưa có từ nào để luyện.',
        )
        return
      }
      navigate('/practice-file', { state: logPracticeLocationState(lines, requestDate) })
    } catch (err) {
      if (
        !isCurrentPracticeRequest({
          requestDate: clickedDate,
          selectedDate: selectedDateRef.current,
          requestId,
          currentRequestId: practiceRequestRef.current,
        })
      ) {
        return
      }
      console.error('study log page: log practice failed', err)
      setPracticeError(
        requestDate === liveToday
          ? 'Không mở được luyện từ hôm nay.'
          : 'Không mở được luyện từ ngày này.',
      )
    } finally {
      if (requestId === practiceRequestRef.current) setPracticeLoading(null)
    }
  }

  async function startNewWordsPractice() {
    const liveToday = studyLog.today()
    const requestId = ++practiceRequestRef.current
    setPracticeLoading('new')
    setPracticeError(null)
    try {
      const lines = await studyLog.listOwnNewPracticeLines(liveToday)
      if (requestId !== practiceRequestRef.current) return
      setNewWords({ date: liveToday, count: lines.length })
      if (lines.length === 0) {
        setPracticeError('Hôm nay chưa có từ mới để luyện.')
        return
      }
      navigate('/practice-file', {
        state: logPracticeLocationState(lines, liveToday, { newOnly: true }),
      })
    } catch (err) {
      if (requestId !== practiceRequestRef.current) return
      console.error('study log page: new words practice failed', err)
      setPracticeError('Không mở được luyện từ mới hôm nay.')
    } finally {
      if (requestId === practiceRequestRef.current) setPracticeLoading(null)
    }
  }

  function setLabelFilter(label: StudyLogLabel | null) {
    setTableFilters((previous) => ({ ...previous, label }))
  }

  /** Clears deck and search; the chosen word type stays. */
  function resetTableFilters() {
    setTableFilters((previous) => ({ ...defaultStudyLogTableFilters(), label: previous.label }))
  }

  function changeLearner(next: StudyLogFilter) {
    setFilter(next)
    resetTableFilters()
  }

  function changeDate(next: string) {
    selectedDateRef.current = next
    practiceRequestRef.current += 1
    setPracticeLoading(null)
    setPracticeError(null)
    setSelectedDate(next)
    resetTableFilters()
  }

  const otherUsers = users.filter((user) => user.user_id !== currentUserId)

  function dateButton(date: string) {
    const day = studyLogDaySummary(days, date)
    const selected = date === selectedDate
    return (
      <button
        key={date}
        type="button"
        aria-pressed={selected}
        onClick={() => changeDate(date)}
        className={filterChipStateClassName(selected)}
      >
        {date === today ? `Hôm nay · ${day.word_count} từ` : `${date} · ${day.word_count} từ`}
      </button>
    )
  }

  return (
    <div>
      <h1 className="mb-0">Nhật ký học</h1>
      <details className={`mt-1 text-sm ${mutedTextClassName}`}>
        <summary>Nhật ký gồm những gì?</summary>
        <p className="mt-1">
          Từ đã học hoặc ôn trên deck, theo ngày giờ Phần Lan. Không gồm luyện file tự do. «Từ
          mới» là từ bạn học lần đầu trong ngày đó.
        </p>
      </details>

      <div className="mt-4 flex flex-wrap gap-2">
        {showPractice ? (
          <Button
            type="button"
            variant="success"
            loading={practiceLoading === 'day'}
            disabled={practiceLoading !== null}
            onClick={() => void startLogPractice()}
          >
            {practiceButtonLabel}
          </Button>
        ) : null}
        <Button
          type="button"
          variant="primary"
          loading={practiceLoading === 'new'}
          disabled={practiceLoading !== null || !newWordCount}
          aria-describedby={newWordsBlockedReason ? 'new-words-blocked' : undefined}
          onClick={() => void startNewWordsPractice()}
        >
          {newWordsPracticeButtonLabel(newWordCount)}
        </Button>
      </div>
      {newWordsBlockedReason ? (
        <p id="new-words-blocked" className={`mt-2 text-sm ${mutedTextClassName}`}>
          {newWordsBlockedReason}
        </p>
      ) : null}

      {practiceError ? (
        <p
          role="alert"
          className="mt-3 text-sm text-[var(--color-danger)] dark:text-[var(--color-danger-dark)]"
        >
          {practiceError}
        </p>
      ) : null}

      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        <Select
          label="Người học"
          value={filter}
          onChange={(event) => changeLearner(event.target.value)}
        >
          <option value="me">Của tôi</option>
          <option value="all">Tất cả mọi người</option>
          {otherUsers.map((user) => (
            <option key={user.user_id} value={user.user_id}>
              {studyLogUserLabel(user, currentUserId ?? '')}
            </option>
          ))}
        </Select>
        <Input
          label="Ngày"
          type="date"
          max={today}
          value={selectedDate}
          onChange={(event) => {
            const next = event.target.value
            if (isIsoDate(next) && next <= today) changeDate(next)
          }}
        />
      </div>

      <div className="mt-4 flex flex-wrap gap-2">{recentDates.map(dateButton)}</div>
      {olderDates.length > 0 ? (
        <details className="mt-2">
          <summary className={`text-sm ${mutedTextClassName}`}>Ngày cũ hơn ({olderDates.length})</summary>
          <div className="mt-2 flex max-h-64 flex-wrap gap-2 overflow-y-auto p-1">
            {olderDates.map(dateButton)}
          </div>
        </details>
      ) : null}

      {loading ? (
        <div className="mt-8">
          <LoadingState />
        </div>
      ) : null}

      {error ? (
        <div className="mt-8">
          <ErrorState message={error}>
            {currentUserId ? (
              <Button type="button" variant="secondary" onClick={() => setReloadKey((key) => key + 1)}>
                Thử lại
              </Button>
            ) : null}
          </ErrorState>
        </div>
      ) : null}

      {!loading && !error ? (
        <div className="mt-8">
          <div role="group" aria-label="Loại từ" className="flex flex-wrap gap-2">
            {wordTypeOptions.map((option) => {
              const selected = tableFilters.label === option.value
              return (
                <Button
                  key={option.label}
                  type="button"
                  variant={selected ? 'primary' : 'secondary'}
                  aria-pressed={selected}
                  onClick={() => setLabelFilter(option.value)}
                  // The filled style has no border of its own; keep both states the same size.
                  className={selected ? 'border border-transparent' : ''}
                >
                  {option.label} ({wordTypeCounts[option.value ?? 'all']})
                </Button>
              )
            })}
          </div>

          {showTableFilters ? (
            <div className="mt-6 grid gap-4">
              <Input
                label="Tìm từ hoặc nghĩa"
                type="search"
                value={tableFilters.query}
                onChange={(event) =>
                  setTableFilters((previous) => ({ ...previous, query: event.target.value }))
                }
                placeholder="ví dụ: paiva, nha"
                autoComplete="off"
              />

              <fieldset>
                <legend className={`mb-2 text-xs ${mutedTextClassName}`}>Deck</legend>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    aria-pressed={tableFilters.deckKey === null}
                    onClick={() => setTableFilters((previous) => ({ ...previous, deckKey: null }))}
                    className={filterChipStateClassName(tableFilters.deckKey === null)}
                  >
                    Tất cả
                  </button>
                  {deckOptions.map((deck) => {
                    const selected = tableFilters.deckKey === deck.key
                    return (
                      <button
                        key={deck.key}
                        type="button"
                        aria-pressed={selected}
                        onClick={() =>
                          setTableFilters((previous) => ({ ...previous, deckKey: deck.key }))
                        }
                        className={filterChipStateClassName(selected)}
                      >
                        {deck.name}
                      </button>
                    )
                  })}
                </div>
              </fieldset>

              <div>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={!filtersActive}
                  onClick={resetTableFilters}
                >
                  Bỏ lọc
                </Button>
              </div>
            </div>
          ) : null}

          <p className="sr-only" aria-live="polite">
            {filteredEntries.length} từ
          </p>
          <div className="mt-4">
            <VocabTable
              items={entriesToVocabTableItems(filteredEntries, {
                showLearner: filter === 'all',
                currentUserId: currentUserId ?? undefined,
                users,
              })}
              showDeck
              showLabel
              showLearner={filter === 'all'}
              caption={`Nhật ký học ngày ${selectedDate}`}
              emptyMessage={studyLogTableEmptyMessage({
                unfilteredCount: entries.length,
                matchingCount: matchingEntries.length,
                label: tableFilters.label,
                filtersActive,
              })}
            />
            {filteredEntries.length === 0 &&
            matchingEntries.length > 0 &&
            tableFilters.label !== null ? (
              <Button
                type="button"
                variant="secondary"
                className="mt-3"
                onClick={() => setLabelFilter(null)}
              >
                Xem tất cả ({matchingEntries.length})
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  )
}
