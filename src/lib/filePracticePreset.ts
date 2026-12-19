import type { ValidLine } from './deckParser'

export const FILE_PRACTICE_TODAY_SOURCE = 'today-log' as const

export type FilePracticePreset = {
  source: typeof FILE_PRACTICE_TODAY_SOURCE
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

/** Read a today-log preset from React Router location.state. Invalid state is ignored. */
export function readFilePracticePreset(state: unknown): FilePracticePreset | null {
  if (!state || typeof state !== 'object') return null
  const record = state as Record<string, unknown>
  if (record.source !== FILE_PRACTICE_TODAY_SOURCE) return null
  if (!Array.isArray(record.lines) || record.lines.length === 0) return null
  if (!record.lines.every(isValidLine)) return null
  return { source: FILE_PRACTICE_TODAY_SOURCE, lines: record.lines }
}

export function todayPracticeLocationState(lines: ValidLine[]): FilePracticePreset {
  return { source: FILE_PRACTICE_TODAY_SOURCE, lines }
}
