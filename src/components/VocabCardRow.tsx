import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Button } from './Button'
import { Input } from './Input'
import type { VocabStatus } from './VocabTable'

export type VocabCardRowItem = {
  id: string
  finnish_word: string
  translation: string
  status?: VocabStatus
}

type VocabCardRowProps = {
  item: VocabCardRowItem
  showStatus?: boolean
  editing: boolean
  saving: boolean
  saveError: string | null
  editLocked: boolean
  onStartEdit: () => void
  onCancel: () => void
  onSave: (finnishWord: string, translation: string) => void
}

function statusClassName(status: VocabStatus): string {
  if (status === 'Đã thuộc') {
    return 'text-[var(--color-success)] dark:text-[var(--color-success-dark)]'
  }
  if (status === 'Đang học') {
    return 'text-[var(--color-accent)] dark:text-[var(--color-accent-dark)]'
  }
  return 'text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]'
}

function isComposingKey(event: KeyboardEvent<HTMLFormElement>): boolean {
  return event.nativeEvent.isComposing || event.keyCode === 229
}

export function VocabCardRow({
  item,
  showStatus = false,
  editing,
  saving,
  saveError,
  editLocked,
  onStartEdit,
  onCancel,
  onSave,
}: VocabCardRowProps) {
  const [draftWord, setDraftWord] = useState(item.finnish_word)
  const [draftMeaning, setDraftMeaning] = useState(item.translation)
  const wordInputRef = useRef<HTMLInputElement>(null)
  const editButtonRef = useRef<HTMLButtonElement>(null)
  const wasEditingRef = useRef(false)

  useEffect(() => {
    if (editing) {
      wordInputRef.current?.focus()
      wasEditingRef.current = true
      return
    }
    if (wasEditingRef.current) {
      editButtonRef.current?.focus()
      wasEditingRef.current = false
    }
  }, [editing, item.id])

  useEffect(() => {
    if (!editing || saving || !saveError) return
    wordInputRef.current?.focus()
  }, [editing, saving, saveError])

  function handleStartEdit() {
    setDraftWord(item.finnish_word)
    setDraftMeaning(item.translation)
    onStartEdit()
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    onSave(draftWord, draftMeaning)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    if (isComposingKey(event)) return
    if (event.key === 'Enter' && saving) {
      event.preventDefault()
      return
    }
    if (event.key !== 'Escape' || saving) return
    event.preventDefault()
    onCancel()
  }

  if (editing) {
    return (
      <tr className="border-b border-[var(--color-border)] last:border-b-0 dark:border-[var(--color-border-dark)]">
        <td colSpan={3} className="max-w-0 py-3">
          <form className="min-w-0 space-y-3" onSubmit={handleSubmit} onKeyDown={handleKeyDown}>
            <Input
              ref={wordInputRef}
              label="Tiếng Phần Lan"
              value={draftWord}
              onChange={(event) => setDraftWord(event.target.value)}
              readOnly={saving}
              autoComplete="off"
            />
            <Input
              label="Nghĩa"
              value={draftMeaning}
              onChange={(event) => setDraftMeaning(event.target.value)}
              readOnly={saving}
              autoComplete="off"
            />
            {saveError ? (
              <p role="alert" className="text-sm text-[var(--color-danger)] dark:text-[var(--color-danger-dark)]">
                {saveError}
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <Button type="submit" variant="primary" loading={saving} disabled={saving}>
                {saving ? 'Đang lưu…' : 'Lưu'}
              </Button>
              <Button type="button" variant="secondary" disabled={saving} onClick={onCancel}>
                Hủy
              </Button>
            </div>
          </form>
        </td>
        <td className="hidden py-3 sm:table-cell" />
      </tr>
    )
  }

  return (
    <tr className="border-b border-[var(--color-border)] last:border-b-0 dark:border-[var(--color-border-dark)]">
      <td className="max-w-0 py-3 pr-3 wrap-anywhere text-[var(--color-text)] dark:text-[var(--color-text-dark)]">
        {item.finnish_word}
        {showStatus && item.status ? (
          <span className={`mt-0.5 block text-xs sm:hidden ${statusClassName(item.status)}`}>
            {item.status}
          </span>
        ) : null}
      </td>
      <td className="max-w-0 py-3 pr-3 wrap-anywhere text-[var(--color-text)] dark:text-[var(--color-text-dark)]">
        {item.translation}
      </td>
      {showStatus && item.status ? (
        <td className={`hidden py-3 pr-3 text-sm sm:table-cell ${statusClassName(item.status)}`}>
          {item.status}
        </td>
      ) : showStatus ? (
        <td className="hidden py-3 pr-3 sm:table-cell" />
      ) : null}
      <td className="py-3 text-right whitespace-nowrap">
        <Button
          ref={editButtonRef}
          type="button"
          variant="secondary"
          className="px-3 py-1.5"
          disabled={editLocked}
          aria-label={`Sửa thẻ ${item.finnish_word}`}
          onClick={handleStartEdit}
        >
          Sửa
        </Button>
      </td>
    </tr>
  )
}
