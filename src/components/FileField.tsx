import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react'
import { buttonSecondaryClassName } from './Button'
import {
  dataTransferHasFiles,
  firstVocabFile,
  vocabFileTypeError,
} from '../lib/vocabFile'

type FileFieldProps = {
  label: string
  accept: string
  fileName: string | null
  onFile: (file: File) => void
  disabled?: boolean
  hint?: string
  error?: string
}

export function FileField({
  label,
  accept,
  fileName,
  onFile,
  disabled = false,
  hint,
  error,
}: FileFieldProps) {
  const generatedId = useId()
  const inputId = generatedId
  const errorId = `${inputId}-error`
  const hintId = `${inputId}-hint`
  const dropHintId = `${inputId}-drop`
  const inputRef = useRef<HTMLInputElement>(null)
  const dragDepthRef = useRef(0)
  const [dragging, setDragging] = useState(false)
  const [typeError, setTypeError] = useState<string | null>(null)

  const shownError = typeError ?? error

  useEffect(() => {
    // Stop the browser from opening a file dropped outside the zone, which
    // would navigate away and discard unsaved form input.
    function preventFileNavigation(event: globalThis.DragEvent) {
      if (!dataTransferHasFiles(event.dataTransfer?.types)) return
      event.preventDefault()
    }

    window.addEventListener('dragover', preventFileNavigation)
    window.addEventListener('drop', preventFileNavigation)
    return () => {
      window.removeEventListener('dragover', preventFileNavigation)
      window.removeEventListener('drop', preventFileNavigation)
    }
  }, [])

  function takeFile(file: File | null) {
    if (!file || disabled) return
    const rejectReason = vocabFileTypeError(file)
    if (rejectReason) {
      setTypeError(rejectReason)
      return
    }
    setTypeError(null)
    onFile(file)
  }

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    takeFile(firstVocabFile(event.target.files))
    event.target.value = ''
  }

  function handleDragEnter(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    event.stopPropagation()
    if (disabled || !dataTransferHasFiles(event.dataTransfer.types)) return
    dragDepthRef.current += 1
    setDragging(true)
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    event.stopPropagation()
    if (disabled) return
    event.dataTransfer.dropEffect = 'copy'
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    event.stopPropagation()
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1)
    if (dragDepthRef.current === 0) setDragging(false)
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    event.stopPropagation()
    dragDepthRef.current = 0
    setDragging(false)
    if (disabled) return
    takeFile(firstVocabFile(event.dataTransfer.files))
  }

  const describedBy =
    [hint ? hintId : null, dropHintId, shownError ? errorId : null].filter(Boolean).join(' ') ||
    undefined

  const zoneClass = dragging
    ? 'rounded-base border border-dashed border-[var(--color-accent)] bg-[var(--color-surface)] p-4 dark:border-[var(--color-accent-dark)] dark:bg-[var(--color-surface-dark)]'
    : 'rounded-base border border-dashed border-[var(--color-border)] p-4 dark:border-[var(--color-border-dark)]'

  return (
    <div className="w-full">
      <label
        htmlFor={inputId}
        className="mb-1 block text-xs text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]"
      >
        {label}
      </label>
      <div
        className={zoneClass}
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <button
            type="button"
            disabled={disabled}
            className={`${buttonSecondaryClassName} disabled:cursor-not-allowed disabled:opacity-50`}
            onClick={() => inputRef.current?.click()}
          >
            {fileName ? 'Đổi file' : 'Chọn file'}
          </button>
          <span className="min-w-0 truncate text-sm text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]">
            {fileName ?? 'Chưa chọn file'}
          </span>
        </div>
        <p
          id={dropHintId}
          className="mt-2 text-xs text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]"
        >
          {dragging ? 'Thả file vào đây.' : 'Kéo thả file .txt hoặc .csv vào đây.'}
        </p>
      </div>
      <input
        ref={inputRef}
        id={inputId}
        type="file"
        accept={accept}
        disabled={disabled}
        onChange={handleChange}
        aria-invalid={shownError ? true : undefined}
        aria-describedby={describedBy}
        className="sr-only"
      />
      {hint ? (
        <p id={hintId} className="mt-2 text-xs text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]">
          {hint}
        </p>
      ) : null}
      {shownError ? (
        <p
          id={errorId}
          role="alert"
          className="mt-2 text-xs text-[var(--color-danger)] dark:text-[var(--color-danger-dark)]"
        >
          {shownError}
        </p>
      ) : null}
    </div>
  )
}
