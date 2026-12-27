import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '../components/Button'
import { Input } from '../components/Input'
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
  const [practiceLoading, setPracticeLoading] = useState(false)
  const [practiceError, setPracticeError] = useState<string | null>(null)
  const selectedDateRef = useRef(selectedDate)
  const practiceRequestRef = useRef(0)
  const openedTodayRef = useRef(today)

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
  }, [currentUserId, filter, selectedDate])

  const dateOptions = studyLogDateOptions(days, today)
  const visibleDates = dateOptions.includes(selectedDate)
    ? dateOptions
    : [...dateOptions, selectedDate]
  const summary = studyLogDaySummary(days, selectedDate)
  const unfilteredWordCount = entries.length > 0 ? entries.length : summary.word_count
  const filtersActive = hasActiveStudyLogTableFilters(tableFilters)
  const filteredEntries = filterStudyLogEntries(entries, tableFilters)
  const filteredSummary = studyLogEntriesSummary(filteredEntries)
  const displaySummary = filtersActive
    ? filteredSummary
    : {
        word_count: unfilteredWordCount,
        new_count: entries.length > 0 ? studyLogEntriesSummary(entries).new_count : summary.new_count,
        review_count:
          entries.length > 0 ? studyLogEntriesSummary(entries).review_count : summary.review_count,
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

  function currentPracticeDate(): string {
    return resolvePracticeDate({
      selectedDate: selectedDateRef.current,
      openedToday: openedTodayRef.current,
      liveToday: studyLog.today(),
    })
  }

  async function startLogPractice() {
    const liveToday = studyLog.today()
    const requestDate = resolvePracticeDate({
      selectedDate,
      openedToday: openedTodayRef.current,
      liveToday,
    })
    const requestId = ++practiceRequestRef.current
    setPracticeLoading(true)
    setPracticeError(null)
    try {
      const lines = await studyLog.listOwnPracticeLines(requestDate)
      if (
        !isCurrentPracticeRequest({
          requestDate,
          selectedDate: currentPracticeDate(),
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
          requestDate,
          selectedDate: currentPracticeDate(),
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
      if (requestId === practiceRequestRef.current) setPracticeLoading(false)
    }
  }

  function setLabelFilter(label: StudyLogLabel | null) {
    setTableFilters((previous) => ({ ...previous, label }))
  }

  function changeLearner(next: StudyLogFilter) {
    setFilter(next)
    setTableFilters(defaultStudyLogTableFilters())
  }

  function changeDate(next: string) {
    selectedDateRef.current = next
    practiceRequestRef.current += 1
    setPracticeLoading(false)
    setPracticeError(null)
    setSelectedDate(next)
    setTableFilters(defaultStudyLogTableFilters())
  }

  const otherUsers = users.filter((user) => user.user_id !== currentUserId)

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1>Nhật ký học</h1>
          <p className={`mt-2 text-sm ${mutedTextClassName}`}>
            Từ đã học hoặc ôn trên deck, theo ngày giờ Phần Lan. Không gồm luyện file tự do.
          </p>
        </div>
        {showPractice ? (
          <Button
            type="button"
            variant="success"
            loading={practiceLoading}
            onClick={() => void startLogPractice()}
          >
            {practiceButtonLabel}
          </Button>
        ) : null}
      </div>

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

      {visibleDates.length > 0 ? (
        <div className="mt-4 flex flex-wrap gap-2">
          {visibleDates.map((date) => {
            const day = studyLogDaySummary(days, date)
            const selected = date === selectedDate
            return (
              <button
                key={date}
                type="button"
                onClick={() => changeDate(date)}
                className={
                  selected
                    ? 'rounded-base border border-[var(--color-accent)] px-3 py-1.5 text-sm text-[var(--color-text)] dark:border-[var(--color-accent-dark)] dark:text-[var(--color-text-dark)]'
                    : 'rounded-base border border-[var(--color-border)] px-3 py-1.5 text-sm text-[var(--color-text-muted)] dark:border-[var(--color-border-dark)] dark:text-[var(--color-text-muted-dark)]'
                }
              >
                {date === today ? `Hôm nay · ${day.word_count} từ` : `${date} · ${day.word_count} từ`}
              </button>
            )
          })}
        </div>
      ) : null}

      {loading ? (
        <p className={`mt-8 ${mutedTextClassName}`} role="status">
          Đang tải...
        </p>
      ) : null}

      {error ? (
        <p
          role="alert"
          className="mt-8 text-sm text-[var(--color-danger)] dark:text-[var(--color-danger-dark)]"
        >
          {error}
        </p>
      ) : null}

      {!loading && !error ? (
        <div className="mt-8">
          {showTableFilters ? (
            <div className="mb-6 grid gap-4">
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

              <fieldset>
                <legend className={`mb-2 text-xs ${mutedTextClassName}`}>Nhãn</legend>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      { value: null, label: 'Tất cả' },
                      { value: 'new', label: 'new' },
                      { value: 'review', label: 'review' },
                    ] as const
                  ).map((option) => {
                    const selected = tableFilters.label === option.value
                    return (
                      <button
                        key={option.label}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setLabelFilter(option.value)}
                        className={filterChipStateClassName(selected)}
                      >
                        {option.label}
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
                  onClick={() => setTableFilters(defaultStudyLogTableFilters())}
                >
                  Bỏ lọc
                </Button>
              </div>
            </div>
          ) : null}

          <p
            className="text-sm text-[var(--color-text)] dark:text-[var(--color-text-dark)]"
            aria-live="polite"
          >
            {displaySummary.word_count} từ
            {displaySummary.new_count > 0 || displaySummary.review_count > 0
              ? ` · ${displaySummary.new_count} new · ${displaySummary.review_count} review`
              : ''}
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
                filteredCount: filteredEntries.length,
                filtersActive,
              })}
            />
          </div>
        </div>
      ) : null}
    </div>
  )
}
