import type { ValidLine } from './deckParser'
import { helsinkiIsoDate, isIsoDate } from './helsinkiDate'

export const FILE_PRACTICE_LOG_SOURCE = 'study-log' as const
/** Older /log sessions used this source and omitted the date (always Helsinki today). */
export const FILE_PRACTICE_TODAY_SOURCE = 'today-log' as const

export type FilePracticePreset = {
  source: typeof FILE_PRACTICE_LOG_SOURCE | typeof FILE_PRACTICE_TODAY_SOURCE
  date: string
  lines: ValidLine[]
}

function isValidLine(value: unknown): value is ValidLine {
  if (!value || typeof value !== 'object') return false
  const line = value as Record<string, unknown>
  return (
    typeof line.lineNumber === 'number' &&
    typeof line.finnishWord === 'string' &&
    line.finnishWord.trim() !== '' &&
    typeof line.translation === 'string' &&
    line.translation.trim() !== ''
  )
}

function isLogSource(
  value: unknown,
): value is typeof FILE_PRACTICE_LOG_SOURCE | typeof FILE_PRACTICE_TODAY_SOURCE {
  return value === FILE_PRACTICE_LOG_SOURCE || value === FILE_PRACTICE_TODAY_SOURCE
}

/** Read a study-log preset from React Router location.state. Invalid state is ignored. */
export function readFilePracticePreset(
  state: unknown,
  today: string = helsinkiIsoDate(),
): FilePracticePreset | null {
  if (!state || typeof state !== 'object') return null
  const record = state as Record<string, unknown>
  if (!isLogSource(record.source)) return null
  if (!Array.isArray(record.lines) || record.lines.length === 0) return null
  if (!record.lines.every(isValidLine)) return null

  let date: string
  if (typeof record.date === 'string' && isIsoDate(record.date)) {
    date = record.date
  } else if (record.source === FILE_PRACTICE_TODAY_SOURCE && record.date === undefined) {
    date = today
  } else {
    return null
  }

  return { source: record.source, date, lines: record.lines }
}

export function logPracticeLocationState(lines: ValidLine[], date: string): FilePracticePreset {
  return { source: FILE_PRACTICE_LOG_SOURCE, date, lines }
}

/** @deprecated Use logPracticeLocationState; kept for the today button path. */
export function todayPracticeLocationState(lines: ValidLine[], today: string): FilePracticePreset {
  return logPracticeLocationState(lines, today)
}

/** Caption on the file-practice setup screen for a log-day session. */
export function filePracticeLogCaption(date: string, today: string, wordCount: number): string {
  const dayLabel = date === today ? 'hôm nay' : `ngày ${date}`
  return `Từ ${dayLabel} — ${wordCount} từ. Không ghi database.`
}

/**
 * Identity of a log preset. A new date or word list must not reuse a previous session
 * (including after reload, which restores location.state).
 */
export function filePracticePresetKey(preset: FilePracticePreset): string {
  const words = preset.lines
    .map((line) => `${line.finnishWord}\u0000${line.translation}`)
    .join('\n')
  return `${preset.date}\n${words}`
}
