/** Shared accept list for vocab uploads: .txt / .csv by extension and MIME. */
export const VOCAB_FILE_ACCEPT = '.txt,.csv,text/plain,text/csv'

export const VOCAB_FILE_TYPE_ERROR = 'Chỉ nhận file .txt hoặc .csv.'

const ACCEPTED_EXTENSIONS = ['.txt', '.csv'] as const

const ACCEPTED_MIME_TYPES = new Set(['text/plain', 'text/csv', 'application/csv'])

function fileExtension(fileName: string): string {
  const trimmed = fileName.trim().toLowerCase()
  const dot = trimmed.lastIndexOf('.')
  if (dot <= 0 || dot === trimmed.length - 1) return ''
  return trimmed.slice(dot)
}

/** True when the name ends in .txt or .csv (case-insensitive). */
export function isAcceptedVocabFileName(fileName: string): boolean {
  const extension = fileExtension(fileName)
  return ACCEPTED_EXTENSIONS.some((accepted) => accepted === extension)
}

/**
 * Accept .txt / .csv by extension. If the name has no extension, fall back to
 * a plain-text or CSV MIME type so some OS drops still work.
 */
export function isAcceptedVocabFile(file: { name: string; type?: string }): boolean {
  if (isAcceptedVocabFileName(file.name)) return true
  if (fileExtension(file.name) !== '') return false
  const mime = (file.type ?? '').trim().toLowerCase()
  return ACCEPTED_MIME_TYPES.has(mime)
}

export function vocabFileTypeError(file: { name: string; type?: string }): string | null {
  return isAcceptedVocabFile(file) ? null : VOCAB_FILE_TYPE_ERROR
}

/** First file in a drop or picker list, or null when the list is empty. */
export function firstVocabFile<T>(files: ArrayLike<T> | null | undefined): T | null {
  if (!files || files.length === 0) return null
  return files[0] ?? null
}

export function dataTransferHasFiles(types: ArrayLike<string> | readonly string[] | undefined): boolean {
  if (!types) return false
  return Array.from(types).includes('Files')
}
