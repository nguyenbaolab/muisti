import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Button, buttonSecondaryClassName } from '../components/Button'
import { FileField } from '../components/FileField'
import { Input } from '../components/Input'
import { ParseErrorList } from '../components/ParseErrorList'
import { parseDeckFile, type ParseError, type ValidLine } from '../lib/deckParser'
import { VOCAB_FILE_ACCEPT } from '../lib/vocabFile'
import {
  filePracticeLogCaption,
  filePracticePresetKey,
  readFilePracticePreset,
} from '../lib/filePracticePreset'
import { helsinkiIsoDate } from '../lib/helsinkiDate'
import {
  advanceSession,
  applyWrong,
  type SessionCard,
} from '../lib/session'
import { m, useMessage } from '../i18n'

type PageState = 'upload' | 'setup' | 'reviewing' | 'done'
type AskMode = 'type' | 'mcq'
type McqDirection = 'meaning' | 'word'
type Form = 'type' | 'mcq_meaning' | 'mcq_word'

const mutedTextClassName =
  'text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]'

const checkboxClassName =
  'mt-1 accent-[var(--color-accent)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)] dark:accent-[var(--color-accent-dark)] dark:focus-visible:outline-[var(--color-accent-dark)]'

function shuffle<T>(items: T[]): T[] {
  const next = [...items]
  for (let i = next.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    const tmp = next[i]
    next[i] = next[j]
    next[j] = tmp
  }
  return next
}

function normalizeAnswer(value: string): string {
  return value.trim().toLowerCase()
}

function weightOf(form: Form): number {
  return form === 'type' ? 2 : 1
}

function pickForm(forms: Form[]): Form {
  const total = forms.reduce((s, f) => s + weightOf(f), 0)
  let r = Math.random() * total
  for (const f of forms) {
    r -= weightOf(f)
    if (r < 0) return f
  }
  return forms[forms.length - 1]
}

function pickMcqOptions(correct: string, pool: string[]): string[] | null {
  const seen = new Set<string>()
  const distractors: string[] = []
  const correctNorm = normalizeAnswer(correct)

  for (const word of shuffle(pool)) {
    const norm = normalizeAnswer(word)
    if (!norm || norm === correctNorm || seen.has(norm)) continue
    seen.add(norm)
    distractors.push(word)
    if (distractors.length === 3) break
  }

  if (distractors.length < 3) return null
  return shuffle([correct, ...distractors])
}

function lineToSessionCard(line: ValidLine, index: number): SessionCard {
  return {
    progressId: String(line.lineNumber),
    vocabItemId: `file-${index}`,
    finnishWord: line.finnishWord,
    translation: line.translation,
    easeFactor: 0,
    intervalDays: 0,
    reviewCount: 0,
    wrongCount: 0,
    totalWrong: 0,
    repeatDebt: 0,
    persisted: false,
  }
}

export function FilePracticePage() {
  const location = useLocation()
  const today = helsinkiIsoDate()
  const initialPreset = readFilePracticePreset(location.state, today)

  const [pageState, setPageState] = useState<PageState>(initialPreset ? 'setup' : 'upload')
  const [fileName, setFileName] = useState<string | null>(null)
  const [fromStudyLog, setFromStudyLog] = useState(Boolean(initialPreset))
  const [logDate, setLogDate] = useState<string | null>(initialPreset?.date ?? null)
  const [logNewOnly, setLogNewOnly] = useState(Boolean(initialPreset?.newOnly))
  const [parseErrors, setParseErrors] = useState<ParseError[]>([])
  const [uploadMessage, setUploadMessage] = useMessage()
  const [validLines, setValidLines] = useState<ValidLine[]>(initialPreset?.lines ?? [])

  const [typeEnabled, setTypeEnabled] = useState(true)
  const [mcqMeaningEnabled, setMcqMeaningEnabled] = useState(true)
  const [mcqWordEnabled, setMcqWordEnabled] = useState(true)
  const [chosenCount, setChosenCount] = useState(initialPreset?.lines.length ?? 0)

  const [queue, setQueue] = useState<SessionCard[]>([])
  const [askMode, setAskMode] = useState<AskMode>('type')
  const [mcqDirection, setMcqDirection] = useState<McqDirection>('word')
  const [mcqOptions, setMcqOptions] = useState<string[]>([])
  const [typedAnswer, setTypedAnswer] = useState('')
  const [selectedOption, setSelectedOption] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<{ correct: boolean; debtAdd: number } | null>(null)
  const [finnishPool, setFinnishPool] = useState<string[]>([])
  const [meaningPool, setMeaningPool] = useState<string[]>([])
  const [completedCards, setCompletedCards] = useState<SessionCard[]>([])
  const [sessionStartTime, setSessionStartTime] = useState<number | null>(null)
  const [initialSessionSize, setInitialSessionSize] = useState(0)
  const [correctAttempts, setCorrectAttempts] = useState(0)
  const [wrongAttempts, setWrongAttempts] = useState(0)
  const [plannedAttempts, setPlannedAttempts] = useState(0)
  const [elapsedSec, setElapsedSec] = useState(0)
  const [questionNumber, setQuestionNumber] = useState(0)

  const typedInputRef = useRef<HTMLInputElement | null>(null)
  const appliedPresetKeyRef = useRef(initialPreset ? filePracticePresetKey(initialPreset) : null)
  const appliedLocationKeyRef = useRef(location.key)

  const enabledForms: Form[] = [
    ...(typeEnabled ? (['type'] as const) : []),
    ...(mcqMeaningEnabled ? (['mcq_meaning'] as const) : []),
    ...(mcqWordEnabled ? (['mcq_word'] as const) : []),
  ]

  function presentCard(
    nextQueue: SessionCard[],
    forms: Form[],
    finnishWords: string[],
    meanings: string[],
  ) {
    const card = nextQueue[0]
    if (!card) return
    setQuestionNumber((n) => n + 1)
    let form = pickForm(forms)
    let options: string[] = []
    if (form === 'mcq_word') {
      const mcq = pickMcqOptions(card.finnishWord, finnishWords)
      if (mcq) {
        options = mcq
      } else {
        form = 'type'
      }
    } else if (form === 'mcq_meaning') {
      const mcq = pickMcqOptions(card.translation, meanings)
      if (mcq) {
        options = mcq
      } else {
        form = 'type'
      }
    }
    if (form === 'type') {
      setAskMode('type')
    } else {
      setAskMode('mcq')
      setMcqDirection(form === 'mcq_meaning' ? 'meaning' : 'word')
    }
    setMcqOptions(options)
    setTypedAnswer('')
    setSelectedOption(null)
    setFeedback(null)
  }

  function handleFile(file: File) {
    setUploadMessage(null)
    setParseErrors([])
    setFileName(null)

    const reader = new FileReader()
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : ''
      const result = parseDeckFile(content)
      setFileName(file.name)

      if (result.errors.length > 0) {
        setParseErrors(result.errors)
        setValidLines([])
        setUploadMessage(null)
        return
      }

      if (result.validLines.length === 0) {
        setParseErrors([])
        setValidLines([])
        setUploadMessage(() => m().filePractice.noValidWords)
        return
      }

      setParseErrors([])
      setUploadMessage(null)
      setValidLines(result.validLines)
      setChosenCount(result.validLines.length)
      setFromStudyLog(false)
      setLogDate(null)
      setPageState('setup')
    }
    reader.onerror = () => {
      setUploadMessage(() => m().file.readFailed)
      setParseErrors([])
      setValidLines([])
    }
    reader.readAsText(file)
  }

  function startFilePractice() {
    if (enabledForms.length === 0 || validLines.length === 0) return

    const max = validLines.length
    const count = Math.min(max, Math.max(1, Math.floor(chosenCount) || 1))
    setChosenCount(count)

    const cards = shuffle(validLines.map(lineToSessionCard)).slice(0, count)
    const finnishWords = cards.map((c) => c.finnishWord)
    const meanings = cards.map((c) => c.translation)

    setCompletedCards([])
    setSessionStartTime(Date.now())
    setInitialSessionSize(cards.length)
    setCorrectAttempts(0)
    setWrongAttempts(0)
    setElapsedSec(0)
    setQuestionNumber(0)
    setPlannedAttempts(cards.length)
    setFinnishPool(finnishWords)
    setMeaningPool(meanings)
    setQueue(cards)
    presentCard(cards, enabledForms, finnishWords, meanings)
    setPageState('reviewing')
  }

  function gradeAnswer(correct: boolean) {
    if (!correct) {
      const card = queue[0]
      if (!card) return
      const nextTotalWrong = card.totalWrong + 1
      const debtAdd = nextTotalWrong === 1 ? 3 : nextTotalWrong === 2 ? 2 : 1
      setQueue((prev) => {
        const current = prev[0]
        if (!current) return prev
        return [applyWrong(current), ...prev.slice(1)]
      })
      setFeedback({ correct: false, debtAdd })
      return
    }

    setFeedback({ correct: true, debtAdd: 0 })
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const card = queue[0]
    if (!card || feedback) return
    if (askMode !== 'type' || typedAnswer.trim() === '') return
    gradeAnswer(normalizeAnswer(typedAnswer) === normalizeAnswer(card.finnishWord))
  }

  /** Tapping an option is the answer; there is no second button. */
  function submitMcqChoice(chosen: string) {
    const card = queue[0]
    if (!card || feedback) return
    setSelectedOption(chosen)
    gradeAnswer(chosen === (mcqDirection === 'meaning' ? card.translation : card.finnishWord))
  }

  function handleNext() {
    if (!feedback) return

    const current = queue[0]
    if (!current) return

    if (feedback.correct) {
      setCorrectAttempts((n) => n + 1)
    } else {
      setWrongAttempts((n) => n + 1)
      setPlannedAttempts((p) => p + feedback.debtAdd)
    }

    const result = advanceSession(queue, completedCards, feedback.correct, initialSessionSize)
    setQueue(result.queue)
    setCompletedCards(result.completedCards)
    if (result.done) {
      setPageState('done')
      return
    }
    presentCard(result.queue, enabledForms, finnishPool, meaningPool)
  }

  function resetToUpload() {
    setPageState('upload')
    setValidLines([])
    setQueue([])
    setCompletedCards([])
    setSessionStartTime(null)
    setInitialSessionSize(0)
    setFinnishPool([])
    setMeaningPool([])
    setFileName(null)
    setFromStudyLog(false)
    setLogDate(null)
    setParseErrors([])
    setUploadMessage(null)
    setChosenCount(0)
    setFeedback(null)
    setTypedAnswer('')
    setSelectedOption(null)
    setCorrectAttempts(0)
    setWrongAttempts(0)
    setPlannedAttempts(0)
    setElapsedSec(0)
    setQuestionNumber(0)
  }

  function backToSetup() {
    setQueue([])
    setCompletedCards([])
    setSessionStartTime(null)
    setFeedback(null)
    setTypedAnswer('')
    setSelectedOption(null)
    setPageState('setup')
  }

  useEffect(() => {
    if (appliedLocationKeyRef.current === location.key) return
    appliedLocationKeyRef.current = location.key
    const preset = readFilePracticePreset(location.state, today)
    if (!preset) return
    const nextKey = filePracticePresetKey(preset)
    if (appliedPresetKeyRef.current === nextKey) return
    appliedPresetKeyRef.current = nextKey
    setFromStudyLog(true)
    setLogDate(preset.date)
    setLogNewOnly(Boolean(preset.newOnly))
    setValidLines(preset.lines)
    setChosenCount(preset.lines.length)
    setFileName(null)
    setParseErrors([])
    setUploadMessage(null)
    setQueue([])
    setCompletedCards([])
    setSessionStartTime(null)
    setInitialSessionSize(0)
    setFinnishPool([])
    setMeaningPool([])
    setFeedback(null)
    setTypedAnswer('')
    setSelectedOption(null)
    setCorrectAttempts(0)
    setWrongAttempts(0)
    setPlannedAttempts(0)
    setElapsedSec(0)
    setQuestionNumber(0)
    setPageState('setup')
  }, [location.key, location.state, today, setUploadMessage])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (pageState !== 'reviewing') return

      if (feedback) {
        if (event.key === 'Enter' && !(event.target as Element | null)?.closest?.('a')) {
          event.preventDefault()
          handleNext()
        }
        return
      }

      if (askMode === 'mcq') {
        const key = event.key.toUpperCase()
        const index = key.charCodeAt(0) - 65
        if (key.length === 1 && index >= 0 && index < mcqOptions.length) {
          event.preventDefault()
          submitMcqChoice(mcqOptions[index])
        }
      }
    }

    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [
    pageState,
    feedback,
    askMode,
    mcqDirection,
    mcqOptions,
    queue,
    completedCards,
    initialSessionSize,
    finnishPool,
    meaningPool,
    enabledForms,
  ])

  useEffect(() => {
    if (pageState !== 'reviewing') return
    const id = setInterval(() => {
      if (sessionStartTime !== null) {
        setElapsedSec(Math.floor((Date.now() - sessionStartTime) / 1000))
      }
    }, 1000)
    return () => clearInterval(id)
  }, [pageState, sessionStartTime])

  useEffect(() => {
    if (pageState === 'reviewing' && askMode === 'type' && !feedback) {
      typedInputRef.current?.focus()
    }
  }, [pageState, askMode, feedback, queue])

  if (pageState === 'upload') {
    return (
      <div className="mx-auto w-full max-w-xl">
        <h1>{m().filePractice.title}</h1>
        <p className={`mt-2 text-sm ${mutedTextClassName}`}>
          {m().filePractice.intro}
        </p>
        <p className={`mt-2 text-sm ${mutedTextClassName}`}>
          {m().filePractice.format}
        </p>
        <div className="mt-8 max-w-lg">
          <FileField
            label={m().file.vocabLabel}
            accept={VOCAB_FILE_ACCEPT}
            fileName={fileName}
            onFile={handleFile}
            hint={m().filePractice.sameFormat}
          />
        </div>
        {parseErrors.length > 0 ? (
          <>
            <p
              role="alert"
              className="mt-4 text-sm text-[var(--color-danger)] dark:text-[var(--color-danger-dark)]"
            >
              {m().filePractice.hasErrors(parseErrors.length)}
              {fileName ? ` (${fileName})` : ''}
            </p>
            <div className="mt-4">
              <ParseErrorList errors={parseErrors} maxVisible={20} />
            </div>
          </>
        ) : null}
        {uploadMessage ? (
          <p
            role="alert"
            className="mt-4 text-sm text-[var(--color-danger)] dark:text-[var(--color-danger-dark)]"
          >
            {uploadMessage}
          </p>
        ) : null}
        <div className="mt-10">
          <Link to="/decks" className={buttonSecondaryClassName}>
            {m().common.backDecks}
          </Link>
        </div>
      </div>
    )
  }

  if (pageState === 'setup') {
    const startDisabled = enabledForms.length === 0
    return (
      <div className="mx-auto w-full max-w-xl">
        <h1>{m().filePractice.title}</h1>
        <p className={`mt-2 text-sm ${mutedTextClassName}`}>
          {fromStudyLog && logDate
            ? filePracticeLogCaption(logDate, today, validLines.length, logNewOnly)
            : m().filePractice.fileSummary(fileName, validLines.length)}
        </p>

        <div className="mt-8 max-w-xs">
          <Input
            label={m().filePractice.howMany}
            type="number"
            min={1}
            max={validLines.length}
            step={1}
            inputMode="numeric"
            value={String(chosenCount)}
            onChange={(e) => {
              const n = Number(e.target.value)
              if (!Number.isFinite(n)) {
                setChosenCount(1)
                return
              }
              setChosenCount(n)
            }}
            onBlur={() => {
              const max = validLines.length
              setChosenCount((n) => Math.min(max, Math.max(1, Math.floor(n) || 1)))
            }}
          />
        </div>

        <fieldset className="mt-8 w-full border-0 p-0">
          <legend className={`mb-2 block text-xs ${mutedTextClassName}`}>{m().session.forms}</legend>
          <div className="flex flex-col gap-3">
            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                type="checkbox"
                checked={typeEnabled}
                onChange={(e) => setTypeEnabled(e.target.checked)}
                className={checkboxClassName}
              />
              <span>
                <span className="block text-sm font-medium text-[var(--color-text)] dark:text-[var(--color-text-dark)]">
                  {m().session.formType}
                </span>
                <span className={`mt-0.5 block text-xs ${mutedTextClassName}`}>
                  {m().session.formTypeHint}
                </span>
              </span>
            </label>
            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                type="checkbox"
                checked={mcqMeaningEnabled}
                onChange={(e) => setMcqMeaningEnabled(e.target.checked)}
                className={checkboxClassName}
              />
              <span>
                <span className="block text-sm font-medium text-[var(--color-text)] dark:text-[var(--color-text-dark)]">
                  {m().session.formMeaning}
                </span>
                <span className={`mt-0.5 block text-xs ${mutedTextClassName}`}>
                  {m().session.formMeaningHint}
                </span>
              </span>
            </label>
            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                type="checkbox"
                checked={mcqWordEnabled}
                onChange={(e) => setMcqWordEnabled(e.target.checked)}
                className={checkboxClassName}
              />
              <span>
                <span className="block text-sm font-medium text-[var(--color-text)] dark:text-[var(--color-text-dark)]">
                  {m().session.formWord}
                </span>
                <span className={`mt-0.5 block text-xs ${mutedTextClassName}`}>
                  {m().session.formWordHint}
                </span>
              </span>
            </label>
          </div>
        </fieldset>

        <details className="mt-3 text-sm">
          <summary className={`cursor-pointer ${mutedTextClassName}`}>{m().filePractice.howTitle}</summary>
          <div className={`mt-2 space-y-2 ${mutedTextClassName}`}>
            <p>{m().filePractice.howPick}</p>
            <p className="hidden sm:block" aria-hidden="true">
              {m().session.keys}
            </p>
          </div>
        </details>

        <div className="mt-8 flex flex-wrap gap-3">
          <Button
            type="button"
            variant="primary"
            disabled={startDisabled}
            onClick={() => startFilePractice()}
          >
            {m().common.startPractice}
          </Button>
          <Button type="button" variant="secondary" onClick={resetToUpload}>
            {fromStudyLog ? m().file.choose : m().file.change}
          </Button>
          {fromStudyLog ? (
            <Link to="/log" className={buttonSecondaryClassName}>
              {m().filePractice.backLog}
            </Link>
          ) : null}
        </div>
        {startDisabled ? (
          <div className={`mt-2 text-sm ${mutedTextClassName}`} role="status">
            {m().session.needForm}
          </div>
        ) : null}
      </div>
    )
  }

  if (pageState === 'done') {
    const wrongCards = completedCards.filter((c) => c.totalWrong > 0)
    const firstTryOk = completedCards.filter((c) => c.totalWrong === 0).length
    const elapsedMs = sessionStartTime ? Date.now() - sessionStartTime : 0
    const elapsedMinutes = Math.floor(elapsedMs / 60000)
    const elapsedSeconds = Math.floor((elapsedMs % 60000) / 1000)
    const elapsedLabel = `${elapsedMinutes}:${elapsedSeconds.toString().padStart(2, '0')}`

    return (
      <div className="mx-auto w-full max-w-xl">
        <h1>{m().session.finished}</h1>
        <div className="font-medium text-[var(--color-text)] dark:text-[var(--color-text-dark)]">
          {m().filePractice.practised(initialSessionSize, elapsedLabel)}
        </div>
        <p className={`mt-2 text-sm ${mutedTextClassName}`}>
          {m().filePractice.memoryOnly}
        </p>

        <div className="mt-8 grid grid-cols-2 gap-x-8 gap-y-6 sm:grid-cols-3">
          <div>
            <div className={`text-xs ${mutedTextClassName}`}>{m().filePractice.firstTry}</div>
            <div
              className={
                firstTryOk > 0
                  ? 'mt-1 text-xl font-light text-[var(--color-success)] dark:text-[var(--color-success-dark)]'
                  : 'mt-1 text-xl font-light text-[var(--color-text)] dark:text-[var(--color-text-dark)]'
              }
            >
              {firstTryOk}
            </div>
          </div>
          <div>
            <div className={`text-xs ${mutedTextClassName}`}>{m().filePractice.missed}</div>
            <div
              className={
                wrongCards.length > 0
                  ? 'mt-1 text-xl font-light text-[var(--color-danger)] dark:text-[var(--color-danger-dark)]'
                  : 'mt-1 text-xl font-light text-[var(--color-text)] dark:text-[var(--color-text-dark)]'
              }
            >
              {wrongCards.length}
            </div>
          </div>
        </div>

        {wrongCards.length > 0 ? (
          <div className="mt-10">
            <h2 className="text-lg font-medium text-[var(--color-text)] dark:text-[var(--color-text-dark)]">
              {m().filePractice.missedWords}
            </h2>
            <ul className="mt-4 space-y-2 text-sm text-[var(--color-text)] dark:text-[var(--color-text-dark)]">
              {wrongCards.map((c) => (
                <li key={c.vocabItemId}>
                  <span className="font-medium">{c.finnishWord}</span>
                  <span className={mutedTextClassName}> — {c.translation}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className={`mt-8 text-sm ${mutedTextClassName}`}>{m().filePractice.noneMissed}</p>
        )}

        <div className="mt-10 flex flex-wrap gap-3">
          <Button type="button" variant="primary" onClick={backToSetup}>
            {fromStudyLog ? m().filePractice.again : m().filePractice.againFile}
          </Button>
          <Button type="button" variant="secondary" onClick={resetToUpload}>
            {m().filePractice.another}
          </Button>
          <Link to="/decks" className={buttonSecondaryClassName}>
            {m().common.backDecks}
          </Link>
        </div>
      </div>
    )
  }

  // reviewing
  const card = queue[0]
  if (!card) {
    return (
      <div className="mx-auto w-full max-w-xl">
        <div className={mutedTextClassName} role="status">
          {m().filePractice.preparing}
        </div>
      </div>
    )
  }

  const canSubmit = !feedback && typedAnswer.trim() !== ''
  const completedCount = completedCards.length
  const hudMinutes = Math.floor(elapsedSec / 60)
  const hudSeconds = String(elapsedSec % 60).padStart(2, '0')
  const hudTime = `${hudMinutes}:${hudSeconds}`
  const showMeaningPrompt = !(askMode === 'mcq' && mcqDirection === 'meaning')
  const feedbackAnswer =
    askMode === 'mcq' && mcqDirection === 'meaning' ? card.translation : card.finnishWord

  return (
    <div className="mx-auto w-full max-w-xl">
      <div className="flex flex-col gap-6">
        <h1 className="sr-only">{m().filePractice.title}</h1>

        {initialSessionSize > 0 ? (
          <div>
            <div className={`text-xs ${mutedTextClassName}`}>
              {m().session.progress(completedCount, initialSessionSize)}
            </div>
            <div className={`mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs ${mutedTextClassName}`}>
              <span>
                {m().session.question(questionNumber, plannedAttempts)}
              </span>
              <span>{m().session.right(correctAttempts)}</span>
              <span>{m().session.wrong(wrongAttempts)}</span>
              <span>{hudTime}</span>
            </div>
            <div
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={initialSessionSize}
              aria-valuenow={completedCount}
              aria-label={m().filePractice.progressLabel}
              className="mt-2 h-0.5 w-full overflow-hidden rounded-base bg-[var(--color-border)] dark:bg-[var(--color-border-dark)]"
            >
              <div
                className="h-full rounded-base bg-[var(--color-accent)] dark:bg-[var(--color-accent-dark)]"
                style={{
                  width: `${initialSessionSize > 0 ? (completedCount / initialSessionSize) * 100 : 0}%`,
                }}
              />
            </div>
          </div>
        ) : null}

        <div>
          <div className={`text-xs ${mutedTextClassName}`}>
            {showMeaningPrompt ? m().session.prompt : m().session.promptFinnish}
          </div>
          <div className="mt-1 break-words text-2xl font-medium leading-snug text-[var(--color-text)] dark:text-[var(--color-text-dark)]">
            {showMeaningPrompt ? card.translation : card.finnishWord}
          </div>
        </div>

        <form className="flex flex-col gap-6" onSubmit={handleSubmit}>
          {askMode === 'type' ? (
            <Input
              ref={typedInputRef}
              label={m().session.typeFinnish}
              type="text"
              value={typedAnswer}
              onChange={(e) => setTypedAnswer(e.target.value)}
              disabled={Boolean(feedback)}
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              className="!text-base"
            />
          ) : (
            <fieldset className="w-full border-0 p-0">
              <legend className={`mb-2 block text-xs ${mutedTextClassName}`}>
                {mcqDirection === 'meaning' ? m().session.chooseMeaning : m().session.chooseFinnish}
              </legend>
              <div>
                {mcqOptions.map((option, index) => {
                  const mark = !feedback
                    ? null
                    : option === (mcqDirection === 'meaning' ? card.translation : card.finnishWord)
                      ? 'right'
                      : option === selectedOption
                        ? 'wrong'
                        : null
                  return (
                    <button
                      key={`${questionNumber}-${index}-${option}`}
                      type="button"
                      disabled={Boolean(feedback)}
                      aria-pressed={selectedOption === option}
                      onClick={() => submitMcqChoice(option)}
                      className={`flex min-h-11 w-full items-center gap-3 border-b border-l-2 border-[var(--color-border)] py-2 pl-2.5 text-left last:border-b-0 enabled:cursor-pointer enabled:hover:bg-[var(--color-surface)] dark:border-[var(--color-border-dark)] dark:enabled:hover:bg-[var(--color-surface-dark)] ${
                        selectedOption === option
                          ? 'border-l-[var(--color-accent)] font-medium dark:border-l-[var(--color-accent-dark)]'
                          : 'border-l-transparent'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-base border border-[var(--color-border)] text-xs ${mutedTextClassName} dark:border-[var(--color-border-dark)]`}
                      >
                        {String.fromCharCode(65 + index)}
                      </span>
                      <span className="min-w-0 flex-1 wrap-anywhere text-base text-[var(--color-text)] dark:text-[var(--color-text-dark)]">
                        {option}
                      </span>
                      {mark === 'right' ? (
                        <span className="shrink-0 text-xs text-[var(--color-success)] dark:text-[var(--color-success-dark)]">
                          {m().session.correctOption}
                        </span>
                      ) : mark === 'wrong' ? (
                        <span className="shrink-0 text-xs text-[var(--color-danger)] dark:text-[var(--color-danger-dark)]">
                          {m().session.yourOption}
                        </span>
                      ) : null}
                    </button>
                  )
                })}
              </div>
            </fieldset>
          )}

          {!feedback ? (
            askMode === 'type' ? (
              <div>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={!canSubmit}
                  className="w-full sm:w-auto"
                >
                  {m().session.answer}
                </Button>
              </div>
            ) : null
          ) : (
            <div
              className="border-t border-[var(--color-border)] pt-6 dark:border-[var(--color-border-dark)]"
              role="status"
              aria-live="polite"
            >
              <div
                className={
                  feedback.correct
                    ? 'text-lg font-medium text-[var(--color-success)] dark:text-[var(--color-success-dark)]'
                    : 'text-lg font-medium text-[var(--color-danger)] dark:text-[var(--color-danger-dark)]'
                }
              >
                {feedback.correct ? m().session.correct : m().session.incorrect}
              </div>
              <div className="mt-2 text-base text-[var(--color-text)] dark:text-[var(--color-text-dark)]">
                <span className={mutedTextClassName}>{m().session.answerIs}</span>
                <strong>{feedbackAnswer}</strong>
              </div>
              <div className="mt-6">
                <Button
                  type="button"
                  variant="primary"
                  onClick={handleNext}
                  className="w-full sm:w-auto"
                >
                  {m().session.next}
                </Button>
              </div>
            </div>
          )}

          <div className={`hidden text-xs sm:block ${mutedTextClassName}`} aria-hidden="true">
            {feedback
              ? m().session.enterContinue
              : askMode === 'type'
                ? m().session.enterAnswer
                : m().session.pickLetter}
          </div>
        </form>
      </div>
    </div>
  )
}
