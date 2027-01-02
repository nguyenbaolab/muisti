import { m } from '../i18n'

export interface ValidLine {
  lineNumber: number
  finnishWord: string
  translation: string
}

export interface ParseError {
  lineNumber: number | null
  rawLine: string
  reason: string
}

const MAX_NON_BLANK_LINES = 500

/** `reason` is read when shown, so the list follows a language switch. */
function parseError(lineNumber: number | null, rawLine: string, reason: () => string): ParseError {
  return {
    lineNumber,
    rawLine,
    get reason() {
      return reason()
    },
  }
}

export function parseDeckFile(content: string): { validLines: ValidLine[]; errors: ParseError[] } {
  const text = content.replace(/^\uFEFF/, '')
  // Split CR, LF, and CRLF. A lone \r is a line break, not part of the word.
  const lines = text.split(/\r\n|\r|\n/)

  let nonBlankCount = 0
  for (const line of lines) {
    if (line.trim() !== '') nonBlankCount++
  }

  // Cap counts non-blank lines only. Over the cap, return that single error.
  if (nonBlankCount > MAX_NON_BLANK_LINES) {
    return {
      validLines: [],
      errors: [
        parseError(null, '', () => m().parse.tooManyLines(nonBlankCount, MAX_NON_BLANK_LINES)),
      ],
    }
  }

  const validLines: ValidLine[] = []
  const errors: ParseError[] = []
  const seen = new Map<string, number>()

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i]
    // Original file line (1-based), including blank lines skipped above this one.
    const lineNumber = i + 1

    // Blank lines carry no word. Skip them quietly at any position.
    if (rawLine.trim() === '') continue

    const sep = rawLine.indexOf(';')
    if (sep === -1) {
      errors.push(parseError(lineNumber, rawLine, () => m().parse.noSeparator))
      continue
    }

    const finnishWord = rawLine.slice(0, sep).trim()
    const translation = rawLine.slice(sep + 1).trim()

    if (!finnishWord) {
      errors.push(parseError(lineNumber, rawLine, () => m().parse.noWord))
      continue
    }

    if (!translation) {
      errors.push(parseError(lineNumber, rawLine, () => m().parse.noMeaning))
      continue
    }

    const key = finnishWord.toLowerCase()
    const firstLine = seen.get(key)
    if (firstLine !== undefined) {
      errors.push(parseError(lineNumber, rawLine, () => m().parse.duplicate(finnishWord, firstLine)))
      continue
    }

    seen.set(key, lineNumber)
    validLines.push({ lineNumber, finnishWord, translation })
  }

  return { validLines, errors }
}
